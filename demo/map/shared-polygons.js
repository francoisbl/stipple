export const POLYGON_SOURCE_ID = "stipple-polygons";
export const FEATURE_ID_PROPERTY = "__stippleFeatureId";

const OVERLAYS = ["idle", "idle-line", "selection"].map((name) => `${POLYGON_SOURCE_ID}-${name}`);
const featureKey = ["get", FEATURE_ID_PROPERTY];

function valueAtZoom(value, zoom) {
  if (!Array.isArray(value) || value[0] !== "step") return value;
  let result = value[2];
  for (let index = 3; index < value.length; index += 2) {
    if (zoom < value[index]) break;
    result = value[index + 1];
  }
  return result;
}

function matchValues(entries, property, fallback, zoom = 0) {
  const values = entries.map(({ featureId, layer }) => [
    featureId, valueAtZoom(layer.paint[property] ?? fallback, zoom),
  ]);
  if (values.every(([, value]) => JSON.stringify(value) === JSON.stringify(values[0][1]))) {
    return values[0][1];
  }
  return ["match", featureKey, ...values.flat(), fallback];
}

// Zoom must stay at the top level of a MapLibre paint expression. Merge all
// feature-specific stop grids there, then choose the image within each stop.
export function patternImageExpression(entries) {
  const stops = new Set();
  for (const { layer } of entries) {
    const value = layer.paint["fill-pattern"];
    if (!Array.isArray(value)) continue;
    for (let index = 3; index < value.length; index += 2) stops.add(value[index]);
  }
  const initial = matchValues(entries, "fill-pattern", "", -Infinity);
  if (!stops.size) return initial;
  return ["step", ["zoom"], initial, ...[...stops].sort((a, b) => a - b)
    .flatMap((zoom) => [zoom, matchValues(entries, "fill-pattern", "", zoom)])];
}

/** One geometry source; styles and selection never resend geometry to workers. */
export function createSharedPolygonStore(map) {
  const features = new Map();
  const layers = new Map();
  const installed = new Map();
  let geometryDirty = false;
  let pending = false;
  let selectedId = null;
  let singlePattern = true;
  let appliedSelectionId = null;
  let appliedSinglePattern;

  function schedule() {
    if (pending) return;
    pending = true;
    queueMicrotask(flush);
  }

  function ensureSource() {
    if (map.getSource(POLYGON_SOURCE_ID)) return;
    map.addSource(POLYGON_SOURCE_ID, {
      // Preserve the editor's string IDs through GeoJSON tiling so feature
      // state addresses the same polygon that MapLibre actually renders.
      promoteId: FEATURE_ID_PROPERTY,
      type: "geojson", data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({ id: OVERLAYS[0], type: "fill", source: POLYGON_SOURCE_ID,
      paint: { "fill-color": "#cbd2cf", "fill-opacity": 0.9 } });
    map.addLayer({ id: OVERLAYS[1], type: "line", source: POLYGON_SOURCE_ID,
      paint: { "line-color": "#87928d", "line-width": 1.2, "line-opacity": 0.9 } });
    map.addLayer({ id: OVERLAYS[2], type: "line", source: POLYGON_SOURCE_ID,
      paint: { "line-color": "#2c6a5b", "line-width": 1.8, "line-opacity": 0.9 } });
  }

  function compiledLayers() {
    const groups = new Map();
    for (const entry of layers.values()) {
      const { layer } = entry;
      const role = layer.type === "line"
        ? `outline-${(layer.paint["line-dasharray"] ?? []).join("-") || "solid"}`
        : layer.id.endsWith("__bg") ? "background"
          : "fill-pattern" in layer.paint ? "pattern" : "solid";
      if (!groups.has(role)) groups.set(role, []);
      groups.get(role).push(entry);
    }
    const result = [];
    // Keep polygon outlines over the two types of fill, and selection last.
    const order = (role) => role === "background" ? 0 : role.startsWith("outline-") ? 2 : 1;
    for (const [role, entries] of [...groups].sort(([a], [b]) => order(a) - order(b))) {
      const first = entries[0].layer;
      const paint = {};
      const defaults = first.type === "line"
        ? { "line-color": "#000000", "line-width": 1.5 }
        : { "fill-opacity": 1, ...(role === "pattern" ? {} : { "fill-color": "#000000" }) };
      for (const [property, fallback] of Object.entries(defaults)) {
        paint[property] = matchValues(entries, property, fallback);
      }
      if (role === "pattern") paint["fill-pattern"] = patternImageExpression(entries);
      if (first.paint["line-dasharray"]?.length) paint["line-dasharray"] = first.paint["line-dasharray"];
      result.push({
        id: `${POLYGON_SOURCE_ID}-${role}`, type: first.type, source: POLYGON_SOURCE_ID,
        filter: ["in", featureKey, ["literal", entries.map(({ featureId }) => featureId)]], paint,
      });
    }
    return result;
  }

  function flush() {
    pending = false;
    if (!map.getSource(POLYGON_SOURCE_ID)) return;
    if (geometryDirty) {
      geometryDirty = false;
      map.getSource(POLYGON_SOURCE_ID).setData({ type: "FeatureCollection", features: [...features.values()] });
    }
    const compiled = compiledLayers();
    const wanted = new Set(compiled.map(({ id }) => id));
    for (const id of installed.keys()) {
      if (!wanted.has(id)) { map.removeLayer(id); installed.delete(id); }
    }
    for (const layer of compiled) {
      const previous = installed.get(layer.id);
      if (!previous) map.addLayer(layer, OVERLAYS[0]);
      else {
        if (JSON.stringify(previous.filter) !== JSON.stringify(layer.filter)) map.setFilter(layer.id, layer.filter);
        for (const [property, value] of Object.entries(layer.paint)) {
          if (JSON.stringify(previous.paint[property]) !== JSON.stringify(value)) map.setPaintProperty(layer.id, property, value);
        }
      }
      installed.set(layer.id, layer);
      map.moveLayer(layer.id, OVERLAYS[0]);
    }
    // Feature-state changes paint without replacing data or changing filters.
    if (appliedSelectionId !== selectedId) {
      if (appliedSelectionId) map.setFeatureState({ source: POLYGON_SOURCE_ID, id: appliedSelectionId }, { selected: false });
      if (selectedId) map.setFeatureState({ source: POLYGON_SOURCE_ID, id: selectedId }, { selected: true });
      appliedSelectionId = selectedId;
    }
    if (appliedSinglePattern !== singlePattern) {
      const selected = ["boolean", ["feature-state", "selected"], false];
      const idleOpacity = singlePattern ? ["case", selected, 0, 0.9] : 0;
      map.setPaintProperty(OVERLAYS[0], "fill-opacity", idleOpacity);
      map.setPaintProperty(OVERLAYS[1], "line-opacity", idleOpacity);
      map.setPaintProperty(OVERLAYS[2], "line-opacity", singlePattern ? ["case", selected, 0.9, 0] : 0);
      appliedSinglePattern = singlePattern;
    }
    OVERLAYS.forEach((id) => map.moveLayer(id));
  }

  return {
    upsert(id, feature) {
      ensureSource();
      features.set(id, { ...feature, id, properties: { ...feature.properties, [FEATURE_ID_PROPERTY]: id } });
      geometryDirty = true;
      schedule();
    },
    remove(id) {
      features.delete(id);
      map.removeFeatureState({ source: POLYGON_SOURCE_ID, id });
      if (appliedSelectionId === id) appliedSelectionId = null;
      geometryDirty = true;
      schedule();
    },
    setSelection(id, single) { selectedId = id; singlePattern = single; schedule(); },
    addLayer(layer) {
      layers.set(layer.id, { featureId: layer.source, layer: { ...layer, paint: { ...layer.paint } } });
      schedule();
    },
    getLayer(id) { return layers.get(id)?.layer; },
    removeLayer(id) { layers.delete(id); schedule(); },
    setPaintProperty(id, property, value) {
      const entry = layers.get(id);
      if (!entry) return;
      entry.layer.paint[property] = value;
      schedule();
    },
    layerIds() { return [...installed.keys(), ...OVERLAYS].filter((id) => map.getLayer(id)); },
  };
}
