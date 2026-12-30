import { makeTile } from "/dist/index.js";
import {
  modernCapabilities, installImageCatalog, createDotSdfTile,
  createSdfTintControl, applyExperimentalBlend,
} from "/demo/experiments/modern-maplibre.js";

const results = document.querySelector("#results");
const params = new URLSearchParams(location.search);
const manifest = await fetch("/node_modules/maplibre-gl/package.json").then((response) => response.json());
const maplibregl = Number(manifest.version.split(".")[0]) >= 6
  ? await import("/node_modules/maplibre-gl/dist/maplibre-gl.mjs")
  : await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/node_modules/maplibre-gl/dist/maplibre-gl.js";
    script.onload = () => resolve(window.maplibregl);
    script.onerror = reject;
    document.head.appendChild(script);
  });
const map = new maplibregl.Map({
  container: "map", center: [0, 0], zoom: 5, attributionControl: false,
  canvasContextAttributes: { preserveDrawingBuffer: true },
  ...(Number(manifest.version.split(".")[0]) < 5 ? { preserveDrawingBuffer: true } : {}),
  style: { version: 8, transition: { duration: 0, delay: 0 }, sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": "#ffffff" } }],
  },
});
const capabilities = modernCapabilities(map, manifest.version);
const polygon = (x, y, image) => ({ type: "Feature", properties: { image }, geometry: {
  type: "Polygon", coordinates: [[[x - 1, y - 1], [x + 1, y - 1], [x + 1, y + 1], [x - 1, y + 1], [x - 1, y - 1]]],
} });
const fullPolygon = { type: "Feature", properties: {}, geometry: {
  type: "Polygon", coordinates: [[[-30, -20], [30, -20], [30, 20], [-30, 20], [-30, -20]]],
} };
const idle = () => new Promise((resolve) => { if (map.loaded() && !map.isMoving()) resolve(); else map.once("idle", resolve); });
const render = (action) => new Promise((resolve) => { map.once("render", resolve); action(); map.triggerRepaint(); });
function pixels() {
  const canvas = map.getCanvas();
  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  const data = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return { data, width: canvas.width, height: canvas.height };
}
function coloredAverage() {
  const { data } = pixels();
  let count = 0, r = 0, g = 0, b = 0;
  for (let index = 0; index < data.length; index += 4) {
    const [red, green, blue] = data.subarray(index, index + 3);
    if (Math.max(red, green, blue) - Math.min(red, green, blue) < 40) continue;
    count++; r += red; g += green; b += blue;
  }
  return { count, r: r / count, g: g / count, b: b / count };
}

map.once("load", async () => {
  try {
    const scenario = params.get("scenario") || "catalog";
    let metrics;
    if (scenario === "catalog") {
      let generated = 0, submittedRgbaBytes = 0;
      const entries = new Map(Array.from({ length: 64 }, (_, index) => [`catalog-${index}`, {
        build: async () => {
          generated++;
          const tile = makeTile("stipple", 128, `rgb(${40 + index * 2}, 100, 90)`, 4, 0, { pixelRatio: 1 });
          submittedRgbaBytes += tile.data.byteLength;
          return tile;
        }, options: { pixelRatio: 1 },
      }]));
      const started = performance.now();
      const catalog = await installImageCatalog(map, entries, { eager: params.get("strategy") === "eager" });
      map.addSource("polygons", { type: "geojson", data: { type: "FeatureCollection", features: [
        polygon(0, 0, "catalog-0"),
        ...Array.from({ length: 63 }, (_, index) => polygon(100 + index * 0.01, 50, `catalog-${index + 1}`)),
      ] } });
      map.addLayer({ id: "pattern", type: "fill", source: "polygons", paint: { "fill-pattern": ["get", "image"] } });
      await idle();
      metrics = { mode: catalog.mode, generated, submittedRgbaBytes, readyMs: performance.now() - started };
      window.lab = { async reveal() {
        map.jumpTo({ center: [100.3, 50], zoom: 5 });
        await idle();
        return { generated, submittedRgbaBytes };
      }, dispose: () => { catalog.dispose(); map.remove(); } };
    } else if (scenario === "tint") {
      const sdf = params.get("strategy") !== "rgba" && capabilities.sdfFill;
      let generated = 1, imageMutations = 1, submittedRgbaBytes = 0;
      const initial = "#206040";
      const tile = sdf ? createDotSdfTile() : makeTile("dots", 32, initial, 10, 0, { pixelRatio: 2 });
      submittedRgbaBytes += tile.data.byteLength;
      map.addImage("dot", tile, { pixelRatio: 2, sdf });
      map.addSource("polygons", { type: "geojson", data: fullPolygon });
      map.addLayer({ id: "pattern", type: "fill", source: "polygons", paint: { "fill-pattern": "dot", "fill-color": initial } });
      const setTint = sdf ? createSdfTintControl(map, "pattern", capabilities, initial) : (color) => {
        const next = makeTile("dots", 32, color, 10, 0, { pixelRatio: 2 });
        generated++; imageMutations++; submittedRgbaBytes += next.data.byteLength;
        map.updateImage("dot", next);
      };
      await idle();
      const before = coloredAverage();
      let mutationCpuMs = 0;
      const started = performance.now();
      for (let index = 0; index < 60; index++) {
        await render(() => {
          const start = performance.now();
          setTint(index % 2 ? "#c03040" : initial);
          mutationCpuMs += performance.now() - start;
        });
      }
      await idle();
      metrics = { mode: sdf ? "sdf" : "rgba-fallback", generated, imageMutations, submittedRgbaBytes,
        elapsedMs: performance.now() - started, mutationCpuMs, before, after: coloredAverage() };
      window.lab = { dispose: () => map.remove() };
    } else {
      map.setPaintProperty("background", "background-color", "#808080");
      map.addSource("polygons", { type: "geojson", data: fullPolygon });
      map.addLayer({ id: "blend", type: "fill", source: "polygons", paint: { "fill-color": "#ff0000", "fill-opacity": 0.5 } });
      const setTint = createSdfTintControl(map, "blend", capabilities, "#ff0000");
      const centerPixel = () => {
        const { data, width, height } = pixels();
        const index = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
        return [...data.subarray(index, index + 4)];
      };
      await idle();
      const normal = centerPixel();
      const blendMode = applyExperimentalBlend(map, "blend", "multiply", capabilities);
      await render(() => {});
      await idle();
      const multiply = centerPixel();
      await render(() => setTint("#0000ff"));
      await idle();
      metrics = { mode: blendMode, normal, multiply, blue: centerPixel(),
        expression: capabilities.globalState ? "global-state" : "literal-fallback" };
      window.lab = { dispose: () => map.remove() };
    }
    window.__modernMetrics = { version: manifest.version, capabilities, scenario, ...metrics };
    results.textContent = JSON.stringify(window.__modernMetrics, null, 2);
    document.documentElement.dataset.ready = "true";
  } catch (error) {
    console.error(error);
    results.textContent = error.message;
    document.documentElement.dataset.ready = "failed";
  }
});
