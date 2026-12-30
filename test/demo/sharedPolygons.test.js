import { describe, expect, it, vi } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { createSharedPolygonStore, FEATURE_ID_PROPERTY, patternImageExpression } from "../../demo/map/shared-polygons.js";

const polygon = { type: "Feature", id: 123, properties: { name: "Original" }, geometry: {
  type: "Polygon", coordinates: [[[4, 50], [5, 50], [5, 51], [4, 51], [4, 50]]],
} };

function setup() {
  const sources = new Map(), layers = new Map();
  const map = {
    getSource: (id) => sources.get(id),
    addSource: vi.fn((id, source) => sources.set(id, { ...source, setData: vi.fn() })),
    getLayer: (id) => layers.get(id),
    addLayer: vi.fn((layer) => layers.set(layer.id, structuredClone(layer))),
    removeLayer: vi.fn((id) => layers.delete(id)),
    moveLayer: vi.fn(),
    setFeatureState: vi.fn(),
    removeFeatureState: vi.fn(),
    setFilter: vi.fn((id, filter) => { layers.get(id).filter = filter; }),
    setPaintProperty: vi.fn((id, property, value) => { layers.get(id).paint[property] = value; }),
  };
  return { map, sources, layers, store: createSharedPolygonStore(map) };
}

describe("shared polygon rendering", () => {
  it("batches geometry into one source and does not resend it on style or selection edits", async () => {
    const app = setup();
    for (let index = 0; index < 64; index++) {
      const id = `feature_${index}`;
      app.store.upsert(id, polygon);
      app.store.addLayer({ id: `${id}__pat`, source: id, type: "fill",
        paint: { "fill-color": index % 2 ? "#ffffff" : "#000000", "fill-opacity": 1 } });
    }
    await Promise.resolve();
    expect(app.sources.size).toBe(1);
    expect(app.layers.size).toBe(2);
    const source = app.sources.values().next().value;
    expect(source.promoteId).toBe(FEATURE_ID_PROPERTY);
    expect(source.setData).toHaveBeenCalledTimes(1);
    const data = source.setData.mock.calls[0][0];
    expect(data.features).toHaveLength(64);
    expect(data.features[0]).toMatchObject({ id: "feature_0", properties: { [FEATURE_ID_PROPERTY]: "feature_0" } });
    expect(polygon.id).toBe(123);
    expect(polygon.properties).toEqual({ name: "Original" });
    app.store.setPaintProperty("feature_0__pat", "fill-color", "#ff0000");
    app.store.setSelection("feature_0", true);
    await Promise.resolve();
    expect(source.setData).toHaveBeenCalledTimes(1);
    expect(app.map.setPaintProperty).toHaveBeenCalled();
    expect(app.map.setFeatureState).toHaveBeenLastCalledWith(
      { source: "stipple-polygons", id: "feature_0" }, { selected: true },
    );
    app.map.setFilter.mockClear();
    app.map.setPaintProperty.mockClear();
    const fill = structuredClone(app.layers.get("stipple-polygons-solid"));
    app.store.setSelection("feature_1", true);
    await Promise.resolve();
    expect(app.map.setFilter).not.toHaveBeenCalled();
    expect(app.map.setPaintProperty).not.toHaveBeenCalled();
    expect(app.layers.get("stipple-polygons-solid")).toEqual(fill);
    expect(app.layers.get("stipple-polygons-selection").paint["line-opacity"]).toEqual(
      ["case", ["boolean", ["feature-state", "selected"], false], 0.9, 0],
    );
    expect(app.map.setFeatureState.mock.calls.slice(-2)).toEqual([
      [{ source: "stipple-polygons", id: "feature_0" }, { selected: false }],
      [{ source: "stipple-polygons", id: "feature_1" }, { selected: true }],
    ]);
    expect(source.setData).toHaveBeenCalledTimes(1);
  });

  it("merges different zoom grids at the top level and produces valid MapLibre styles", async () => {
    const app = setup();
    const entries = [
      { featureId: "one", layer: { paint: { "fill-pattern": ["step", ["zoom"], "a0", 10, "a10", 12, "a12"] } } },
      { featureId: "two", layer: { paint: { "fill-pattern": ["step", ["zoom"], "b0", 11, "b11"] } } },
    ];
    const expression = patternImageExpression(entries);
    expect(expression.slice(0, 2)).toEqual(["step", ["zoom"]]);
    expect(expression.filter((value) => typeof value === "number")).toEqual([10, 11, 12]);
    expect(expression[4]).toEqual(["match", ["get", FEATURE_ID_PROPERTY], "one", "a10", "two", "b0", ""]);
    for (const entry of entries) {
      app.store.upsert(entry.featureId, polygon);
      app.store.addLayer({ id: `${entry.featureId}__pat`, source: entry.featureId, type: "fill", paint: entry.layer.paint });
    }
    await Promise.resolve();
    const errors = validateStyleMin({ version: 8,
      sources: { "stipple-polygons": { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
      layers: [...app.layers.values()],
    });
    expect(errors.map(({ message }) => message)).toEqual([]);
  });

  it("groups outlines by dash pattern and removes obsolete layers and features", async () => {
    const app = setup();
    for (const [id, dash] of [["one", []], ["two", [1, 2]]]) {
      app.store.upsert(id, polygon);
      app.store.addLayer({ id: `${id}__line`, source: id, type: "line", paint: {
        "line-color": "#000000", "line-width": 2, ...(dash.length ? { "line-dasharray": dash } : {}),
      } });
    }
    await Promise.resolve();
    expect(app.layers.size).toBe(3);
    app.store.removeLayer("one__line");
    app.store.remove("one");
    app.store.setSelection("two", false);
    await Promise.resolve();
    expect(app.layers.size).toBe(2);
    expect(app.layers.get("stipple-polygons-selection").paint["line-opacity"]).toBe(0);
    const data = app.sources.values().next().value.setData.mock.lastCall[0];
    expect(data.features.map(({ id }) => id)).toEqual(["two"]);
  });
});
