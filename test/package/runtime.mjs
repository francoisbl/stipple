import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as api from "stipple-maplibre";

const entry = fileURLToPath(import.meta.resolve("stipple-maplibre"));
assert(entry.startsWith(resolve("node_modules/stipple-maplibre") + sep), "Must resolve the installed tarball");
const definition = { kind: "geometric", pattern: "stipple", size: 24, color: "#1f4e79", weight: 2, angle: 45 };
const tile = api.makeTile("stipple", 24, "#1f4e79", 2, 45, { pixelRatio: 2 });
assert.equal(tile.width, 48);
assert.equal(tile.data.length, 48 * 48 * 4);
assert.deepEqual(tile.data, api.makeTile("stipple", 24, "#1f4e79", 2, 45, { pixelRatio: 2 }).data);
const pattern = api.patternFromLegacyDefinition(definition, { id: "package-smoke" });
assert.deepEqual(api.parsePattern(JSON.parse(api.serializePattern(pattern))), pattern);
const fragment = api.createPatternStyleFragment(pattern);
const registrations = fragment.layers.flatMap((layer) => layer.metadata?.[api.CANONICAL_PATTERN_METADATA_KEY]?.patterns ?? []);
assert.equal(registrations.length, 1);
const canonicalTile = await api.createPatternTile(pattern, { pixelRatio: 1 });
assert(canonicalTile.data.some((value, index) => index % 4 === 3 && value > 0));
const images = new Map(), layers = new Map();
await api.addPatternFill({
  getStyle: () => ({ version: 8 }), getSource: () => ({}), getLayer: (id) => layers.get(id),
  hasImage: (id) => images.has(id), addImage: (id, image) => images.set(id, image),
  updateImage: (id, image) => images.set(id, image), addLayer: (layer) => layers.set(layer.id, layer),
  removeLayer: (id) => layers.delete(id), removeImage: (id) => images.delete(id), triggerRepaint() {},
}, { sourceId: "polygons", pattern: fragment });
assert.equal(images.size, 1);
assert(layers.has("polygons__pat"));
assert([...layers.values()].every((layer) => layer.source === "polygons" && !("source-layer" in layer)));
const schema = JSON.parse(await readFile(fileURLToPath(import.meta.resolve("stipple-maplibre/schema/pattern-metadata-v1.schema.json")), "utf8"));
assert(schema.properties);
const context = { console, Uint8Array, Uint8ClampedArray, TextEncoder, TextDecoder, URL, setTimeout, clearTimeout };
runInNewContext(await readFile(resolve(dirname(entry), "index.global.js"), "utf8"), context);
assert.equal(typeof context.MaplibrePatternFills.addPatternFill, "function");
assert.equal(context.MaplibrePatternFills.makeTile("dots", 16, "#1f4e79", 2, 0).width, 16);
console.log(JSON.stringify({ node: process.version, exports: Object.keys(api).length, images: images.size,
  installedLayers: layers.size, esm: true, iife: true, schema: true }));
