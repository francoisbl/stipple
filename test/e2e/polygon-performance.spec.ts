import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";

test("keeps 64 polygons bounded while editing independent styles", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "Canonical performance sample");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  const baselineRef = process.env.E2E_POLYGON_BASELINE_REF;
  if (baselineRef) {
    // Load the historical coordinator with today's local MapLibre build and
    // the same offline basemap/ready signal, without changing working files.
    const baseline = execFileSync("git", ["show", `${baselineRef}:demo/app.js`], { encoding: "utf8" })
      .replace('const libertyStyle = await fetch(', 'const libertyStyle = new URLSearchParams(location.search).get("basemap") === "neutral" ? null : await fetch(')
      .replace('initializePlaygroundHistory();', 'initializePlaygroundHistory(); document.documentElement.dataset.playgroundReady = "true";');
    await page.route("**/app.js?*", (route) => route.fulfill({ body: baseline, contentType: "text/javascript" }));
  }
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ body: "", contentType: "text/css" }));
  await page.addInitScript(() => {
    let library: unknown;
    Object.defineProperty(window, "maplibregl", {
      configurable: true,
      get: () => library,
      set(value) {
        library = { ...value, Map: new Proxy(value.Map, {
          construct(Target, args) {
            const map = new Target(...args);
            if (args[0].container === "map") (window as any).__testMap = map;
            return map;
          },
        }) };
      },
    });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => undefined } });
  });
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  async function heapBytes() {
    await cdp.send("HeapProfiler.collectGarbage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    return metrics.find(({ name }) => name === "JSHeapUsedSize")!.value;
  }
  const heapBeforeBytes = await heapBytes();
  const features = Array.from({ length: 64 }, (_, index) => {
    const x = 4 + (index % 8) * 0.02, y = 50 + Math.floor(index / 8) * 0.02;
    return { type: "Feature", properties: { name: `Cell ${index}` }, geometry: {
      type: "Polygon", coordinates: [[[x, y], [x + 0.01, y], [x + 0.01, y + 0.01], [x, y + 0.01], [x, y]]],
    } };
  });
  const started = Date.now();
  await page.locator("#vectorFile").setInputFiles({
    name: "grid-64.geojson", mimeType: "application/geo+json",
    buffer: Buffer.from(JSON.stringify({ type: "FeatureCollection", features })),
  });
  await expect(page.locator("#polygonCount")).toHaveText("64 polygons");
  await page.evaluate(() => new Promise<void>((resolve) => {
    const map = (window as any).__testMap;
    if (map.loaded() && !map.isMoving()) resolve();
    else map.once("idle", resolve);
  }));
  const importToIdleMs = Date.now() - started;
  const heapAfterBytes = await heapBytes();
  const metrics = await page.evaluate(async () => {
    const map = (window as any).__testMap, style = map.getStyle();
    const samples: number[] = [];
    let previous = performance.now();
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      const now = performance.now(); samples.push(now - previous); previous = now;
      map.triggerRepaint();
    }
    return {
      geojsonSources: Object.values(style.sources).filter((source: any) => source.type === "geojson").length,
      polygonLayers: style.layers.filter((layer: any) => /feature_|stipple-polygons/.test(layer.id)).length,
      meanFrameMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    };
  });
  await testInfo.attach("polygon-performance", {
    contentType: "application/json", body: Buffer.from(JSON.stringify({
      baselineRef: baselineRef ?? null, importToIdleMs, heapBeforeBytes, heapAfterBytes,
      browserVersion: browser.version(),
      heapGrowthBytes: heapAfterBytes - heapBeforeBytes, ...metrics,
    }, null, 2)),
  });
  console.log("POLYGON_METRICS", JSON.stringify({ importToIdleMs, heapBeforeBytes, heapAfterBytes,
    heapGrowthBytes: heapAfterBytes - heapBeforeBytes, ...metrics }));
  if (!baselineRef) {
    expect(metrics.geojsonSources).toBe(1);
    expect(metrics.polygonLayers).toBeLessThanOrEqual(7);

    await page.getByRole("button", { name: "Solid fill", exact: true }).click();
    await page.locator("#patColorHex").fill("#ff0000");
    // Click a different polygon on the map: source is shared, so the hit must
    // be resolved from its internal feature property rather than hit.source.
    const point = await page.evaluate(() => (window as any).__testMap.project([4.025, 50.005]));
    await page.locator("#map").click({ position: { x: point.x, y: point.y } });
    await expect(page.locator("#activePolygonLabel")).toHaveText("Cell 1");
    await expect(page.locator("#patColorHex")).toHaveValue("#2c6a5b");
    await page.getByRole("button", { name: "Line patterns", exact: true }).click();
    await page.locator("#patternFineTune summary").click();
    await page.locator("#geometricScaleModeSeg [data-geometric-scale-mode=map]").click();
    await page.getByRole("button", { name: "Background & outline", exact: true }).click();
    await page.locator("#dashSeg [data-d=dotted]").click();
    await expect.poll(() => page.evaluate(() => {
      const map = (window as any).__testMap;
      return map.getLayer("stipple-polygons-outline-1-2") != null;
    })).toBe(true);
    await page.evaluate(() => (window as any).__testMap.jumpTo({ center: [4.025, 50.005], zoom: 12.5 }));
    const style = await page.evaluate(() => (window as any).__testMap.getStyle());
    expect(style.layers.find((layer: any) => layer.id === "stipple-polygons-solid").paint["fill-color"]).toBe("#ff0000");
    expect(style.layers.find((layer: any) => layer.id === "stipple-polygons-pattern").paint["fill-pattern"][0]).toBe("step");
    expect(style.layers.filter((layer: any) => layer.source === "stipple-polygons").length).toBeLessThanOrEqual(8);

    for (const context of ["Categorized", "Graduated", "Single pattern"]) {
      await page.getByRole("button", { name: context, exact: true }).click();
      await expect.poll(() => page.evaluate(() => {
        const style = (window as any).__testMap.getStyle();
        return Object.values(style.sources).filter((source: any) => source.type === "geojson").length;
      })).toBe(1);
    }
    await expect(page.locator("#polygonCount")).toHaveText("64 polygons");
  }
  expect(errors).toEqual([]);
});
