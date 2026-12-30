import { copySpriteTile, packSpriteAtlas, resizePeriodicTile } from "./sprite-atlas.js";
import { tileImageToPng } from "./png.js";

const MAX_LOGICAL_PIXELS = 2048 * 2048;
const ROOT = "maplibre-sprite/";

function signature(registration) {
  // Registrations come from normalized exports. Sort keys for alias checks.
  return JSON.stringify(registration.pattern ?? registration.definition, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value,
  );
}

export function collectSpriteRegistrations(fragment, legacyKey, canonicalKey) {
  const unique = new Map();
  function add(item) {
    if (typeof item?.imageId !== "string" || !item.imageId.trim() || !(item.pattern || item.definition)) {
      throw new TypeError("Invalid image registration in the exported style");
    }
    const previous = unique.get(item.imageId);
    if (previous && signature(previous) !== signature(item)) throw new Error(`Conflicting sprite definitions use image id "${item.imageId}"`);
    unique.set(item.imageId, item);
  }
  for (const layer of fragment.layers) {
    const legacy = layer.metadata?.[legacyKey];
    if (legacy) {
      add({ imageId: legacy.imageId, definition: legacy.definition });
      for (const variant of legacy.variants ?? []) add(variant);
    }
    for (const entry of layer.metadata?.[canonicalKey]?.patterns ?? []) add(entry);
  }
  return [...unique.values()].sort((a, b) => a.imageId < b.imageId ? -1 : a.imageId > b.imageId ? 1 : 0);
}

export function spriteExampleStyle(fragment, properties = [{}]) {
  if (!properties.length) properties = [{}];
  const columns = Math.min(8, properties.length);
  return {
    version: 8,
    name: "Stipple sprite example",
    // MapLibre requires an absolute sprite URL. The deployment host is unknown
    // at export time, so this is the one documented field the user must edit.
    sprite: "https://example.com/maplibre-sprite/sprite",
    center: [(columns - 1) * 0.02 + 0.01, (Math.ceil(properties.length / columns) - 1) * 0.02 + 0.01],
    zoom: 13 - Math.log2(Math.max(columns, Math.ceil(properties.length / columns))),
    sources: { polygons: { type: "geojson", data: {
      type: "FeatureCollection",
      features: properties.map((values, index) => {
        const x = (index % columns) * 0.04, y = Math.floor(index / columns) * 0.04;
        return { type: "Feature", properties: values, geometry: { type: "Polygon", coordinates: [
          [[x, y], [x + 0.02, y], [x + 0.02, y + 0.02], [x, y + 0.02], [x, y]],
        ] } };
      }),
    } } },
    layers: [{ id: "example-background", type: "background", paint: { "background-color": "#ffffff" } },
      ...fragment.layers.map((template) => {
        const layer = JSON.parse(JSON.stringify(template));
        layer.id = layer.id.split("<source>").join("polygons");
        layer.source = "polygons";
        delete layer["source-layer"];
        delete layer.metadata;
        return layer;
      })],
  };
}

const readme = `# MapLibre sprite

This bundle uses the standard MapLibre sprite format. It needs no Stipple
runtime, image installer or pattern metadata interpreter.

## Deploy

1. Host the whole folder over HTTP(S).
2. Set the sprite field of style.json to your absolute sprite URL, without
   extension, for example https://your-host.example/maps/sprite.
3. Use the URL of style.json as the style option of a normal MapLibre map.

MapLibre automatically requests sprite.png + sprite.json or
sprite@2x.png + sprite@2x.json according to the display pixel ratio.

## Files

- sprite.png / sprite.json: 1x atlas and image index.
- sprite@2x.png / sprite@2x.json: 2x atlas and index, at identical logical sizes.
- style.json: complete version-8 style with original synthetic rectangle
  examples. No imported user geometry is included.
- layers.json: source-neutral style layers to adapt to your own data.

For your own existing style, set its root sprite URL and copy layers.json
layers, replacing <source> and removing source-layer for GeoJSON (or supplying
the vector source-layer name). Preserve the image identifiers in fill-pattern.
Categorized features need the category values used by the layers; graduated
features need their zero-based step value, as shown in style.json.

The sprites contain RGBA pattern images (sdf: false); text and SVG are already
rasterized and require no fonts or external SVG files at runtime. Ground-scale
zoom expressions and every registered image variant are preserved.

The atlas is bounded to 2048x2048 at 1x and 4096x4096 at 2x. If a design is too
large, export fewer patterns or use the individual PNG bundle instead.
Whole-symbol placement requires live geometry and is not a repeating sprite.
`;

/** Render 1x first, then render/copy one 2x image at a time to bound memory. */
export async function buildSpriteFiles(fragment, registrations, renderTile, {
  properties = [{}],
  encodePng = async (tile) => new Uint8Array(await (await tileImageToPng(tile)).arrayBuffer()),
} = {}) {
  if (registrations.length > 1024) throw new RangeError("A sprite can contain at most 1,024 patterns");
  const entries = [];
  let pixels = 0;
  for (const registration of registrations) {
    const tile = await renderTile(registration, 1);
    pixels += tile.width * tile.height;
    if (pixels > MAX_LOGICAL_PIXELS) throw new RangeError("The sprite exceeds its atlas budget. Use fewer patterns or the individual PNG export");
    entries.push({ id: registration.imageId, tile, sdf: false });
  }
  const base = packSpriteAtlas(entries);
  const retina = { width: base.image.width * 2, height: base.image.height * 2,
    data: new Uint8Array(base.image.width * base.image.height * 16) };
  const retinaIndex = Object.create(null);
  for (let index = 0; index < registrations.length; index++) {
    const registration = registrations[index];
    const descriptor = base.index[registration.imageId];
    const tile = resizePeriodicTile(await renderTile(registration, 2), descriptor.width * 2, descriptor.height * 2);
    const scaled = { x: descriptor.x * 2, y: descriptor.y * 2, width: tile.width, height: tile.height, pixelRatio: 2, sdf: false };
    copySpriteTile(retina, tile, scaled.x, scaled.y, 2);
    retinaIndex[registration.imageId] = scaled;
  }
  const layers = JSON.parse(JSON.stringify(fragment));
  for (const layer of layers.layers) delete layer.metadata;
  return {
    [`${ROOT}sprite.png`]: await encodePng(base.image),
    [`${ROOT}sprite.json`]: JSON.stringify(base.index, null, 2),
    [`${ROOT}sprite@2x.png`]: await encodePng(retina),
    [`${ROOT}sprite@2x.json`]: JSON.stringify(retinaIndex, null, 2),
    [`${ROOT}style.json`]: JSON.stringify(spriteExampleStyle(fragment, properties), null, 2),
    [`${ROOT}layers.json`]: JSON.stringify(layers, null, 2),
    [`${ROOT}README.md`]: readme,
  };
}
