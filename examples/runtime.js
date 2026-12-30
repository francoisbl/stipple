import * as maplibregl from "../node_modules/maplibre-gl/dist/maplibre-gl.mjs";
import { patternFromLegacyDefinition, createPatternStyleFragment, addPatternFill } from "../dist/index.js";

const map = new maplibregl.Map({
  container: "map", center: [0, 0], zoom: 11, attributionControl: false,
  style: { version: 8, sources: { polygons: { type: "geojson", data: {
    type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [
      [[-0.05, -0.035], [0.05, -0.035], [0.05, 0.035], [-0.05, 0.035], [-0.05, -0.035]],
    ] },
  } } }, layers: [{ id: "background", type: "background", paint: { "background-color": "#ffffff" } }] },
});
map.getCanvas().setAttribute("aria-label", "Pattern example map");
map.on("error", (event) => console.error(event.error));
map.once("load", async () => {
  try {
    const pattern = patternFromLegacyDefinition({
      kind: "geometric", pattern: "hachures", size: 24,
      color: "#1f4e79", weight: 2, angle: 45,
    }, { id: "example-hatch", background: { color: "#eef4f1", opacity: 1 } });
    await addPatternFill(map, { sourceId: "polygons", pattern: createPatternStyleFragment(pattern) });
    document.getElementById("status").textContent = "Pattern installed";
  } catch (error) {
    document.getElementById("status").textContent = error.message;
    console.error(error);
  }
});
