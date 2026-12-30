// Internal experiments only. These helpers are deliberately not exported by
// the npm package or enabled in the playground's production renderer.
export function modernCapabilities(map, version) {
  const parsed = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const major = Number(parsed?.[1]), minor = Number(parsed?.[2]);
  // Only versions in the tested 4–6 support contract are considered here.
  return {
    resolver: typeof map.setMissingStyleImageResolver === "function",
    sdfFill: major === 6 && minor >= 8,
    layerBlend: major === 6 && minor >= 20,
    globalState: typeof map.setGlobalStateProperty === "function",
  };
}

/** Catalog owns the resolver slot on this experimental map. */
export async function installImageCatalog(map, entries, { eager = false } = {}) {
  const pending = new Map();
  let disposed = false;
  const lazy = !eager && typeof map.setMissingStyleImageResolver === "function";
  function install(id) {
    if (disposed || !entries.has(id) || map.hasImage(id)) return Promise.resolve();
    if (pending.has(id)) return pending.get(id);
    const job = Promise.resolve().then(() => entries.get(id).build()).then((image) => {
      if (!disposed && !map.hasImage(id)) map.addImage(id, image, entries.get(id).options);
    }).finally(() => pending.delete(id));
    pending.set(id, job);
    return job;
  }
  if (lazy) map.setMissingStyleImageResolver(install);
  else await Promise.all([...entries.keys()].map(install));
  return {
    mode: lazy ? "lazy-resolver" : "eager-fallback",
    dispose() {
      if (disposed) return;
      disposed = true;
      if (lazy) map.setMissingStyleImageResolver(null);
    },
  };
}

/** Analytic monochrome dot SDF, matching MapLibre's 0.75 edge threshold. */
export function createDotSdfTile({ size = 32, pixelRatio = 2, radius = 5 } = {}) {
  if (![size, pixelRatio, radius].every((value) => Number.isFinite(value) && value > 0) || radius >= size / 2) {
    throw new RangeError("SDF size, pixel ratio and radius must describe a finite dot inside its tile");
  }
  const width = Math.round(size * pixelRatio);
  if (width < 2 || width > 512) throw new RangeError("SDF prototype tiles must be between 2 and 512 physical pixels");
  const data = new Uint8Array(width * width * 4);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const signedDistance = radius * pixelRatio - Math.hypot(x + 0.5 - width / 2, y + 0.5 - width / 2);
      data[(y * width + x) * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, 0.75 + signedDistance / (8 * pixelRatio))));
    }
  }
  return { width, height: width, data };
}

export function createSdfTintControl(map, layerId, capabilities, initialColor) {
  const property = "stipple-experiment-tint";
  if (capabilities.globalState) {
    map.setGlobalStateProperty(property, initialColor);
    map.setPaintProperty(layerId, "fill-color", ["to-color", ["global-state", property]]);
  } else map.setPaintProperty(layerId, "fill-color", initialColor);
  return (color) => {
    if (capabilities.globalState) map.setGlobalStateProperty(property, color);
    else map.setPaintProperty(layerId, "fill-color", color);
  };
}

export function applyExperimentalBlend(map, layerId, requested, capabilities) {
  if (!["normal", "multiply", "screen"].includes(requested)) throw new TypeError("Unsupported experimental blend mode");
  if (!capabilities.layerBlend) return "normal-fallback";
  map.setPaintProperty(layerId, "fill-layer-blend", requested);
  return requested;
}
