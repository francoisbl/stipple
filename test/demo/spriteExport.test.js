import { describe, expect, it } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { buildSpriteFiles, collectSpriteRegistrations, spriteExampleStyle } from "../../demo/io/sprite-export.js";

const legacyKey = "legacy";
const canonicalKey = "canonical";
const definition = { kind: "geometric", pattern: "hachures", size: 12, color: "red" };
const layer = {
  id: "<source>__pattern", type: "fill", source: "<source>", "source-layer": "<source-layer>",
  filter: ["==", ["get", "category"], "forest"],
  paint: { "fill-pattern": ["step", ["zoom"], "small", 12, "large"] },
  metadata: { [legacyKey]: { imageId: "small", definition, variants: [
    { imageId: "large", definition: { ...definition, size: 24 } },
  ] } },
};
const fragment = { layers: [layer] };

describe("sprite bundle", () => {
  it("collects legacy variants and canonical recipes and deduplicates aliases", () => {
    const pattern = { version: 1, kind: "pattern", id: "glyph", fill: { family: "glyph" } };
    const combined = { layers: [...fragment.layers, { metadata: { [canonicalKey]: { patterns: [
      { imageId: "glyph", pattern }, { imageId: "glyph", pattern: { ...pattern } },
    ] } } }] };
    const registrations = collectSpriteRegistrations(combined, legacyKey, canonicalKey);
    expect(registrations.map(({ imageId }) => imageId)).toEqual(["glyph", "large", "small"]);
    expect(registrations[0].pattern).toEqual(pattern);
  });

  it("rejects conflicting image IDs instead of silently changing a pattern", () => {
    const conflict = { layers: [layer, { metadata: { [legacyKey]: { imageId: "small", definition: { ...definition, size: 99 } } } }] };
    expect(() => collectSpriteRegistrations(conflict, legacyKey, canonicalKey)).toThrow(/Conflicting/);
    expect(() => collectSpriteRegistrations({ layers: [{ metadata: { [legacyKey]: {} } }] }, legacyKey, canonicalKey)).toThrow(/Invalid/);
  });

  it("creates a valid complete style retaining filters, zoom expressions and example values", () => {
    const original = JSON.stringify(fragment);
    const style = spriteExampleStyle(fragment, [{ category: "forest" }, { category: "water" }]);
    expect(validateStyleMin(style)).toEqual([]);
    expect(style.layers[1]).toMatchObject({ id: "polygons__pattern", source: "polygons", filter: layer.filter, paint: layer.paint });
    expect(style.layers[1]).not.toHaveProperty("metadata");
    expect(style.layers[1]).not.toHaveProperty("source-layer");
    expect(style.sources.polygons.data.features.map(({ properties }) => properties)).toEqual([{ category: "forest" }, { category: "water" }]);
    expect(JSON.stringify(fragment)).toBe(original);
    expect(style.sprite).toMatch(/^https:\/\//);
  });

  it("renders real 1x/2x requests and normalizes fractional logical sizes", async () => {
    const calls = [], encoded = [];
    const registrations = collectSpriteRegistrations(fragment, legacyKey, canonicalKey);
    const files = await buildSpriteFiles(fragment, registrations, async (registration, ratio) => {
      calls.push([registration.imageId, ratio]);
      // Simulate ceil(3.2 * DPR): physical widths differ by more than exactly 2x.
      const width = ratio === 1 ? 4 : 7, height = ratio === 1 ? 3 : 5;
      return { width, height, data: new Uint8Array(width * height * 4).fill(255) };
    }, { properties: [{ category: "forest" }], encodePng: async (image) => {
      encoded.push(image);
      return image.data;
    } });
    expect(Object.keys(files)).toHaveLength(7);
    expect(calls).toEqual([["large", 1], ["small", 1], ["large", 2], ["small", 2]]);
    const base = JSON.parse(files["maplibre-sprite/sprite.json"]);
    const retina = JSON.parse(files["maplibre-sprite/sprite@2x.json"]);
    expect(Object.keys(base).sort()).toEqual(Object.keys(retina).sort());
    for (const id of Object.keys(base)) {
      expect(retina[id]).toEqual({ x: base[id].x * 2, y: base[id].y * 2,
        width: base[id].width * 2, height: base[id].height * 2, pixelRatio: 2, sdf: false });
    }
    expect(encoded[1].width).toBe(encoded[0].width * 2);
    expect(encoded[1].height).toBe(encoded[0].height * 2);
    expect(JSON.parse(files["maplibre-sprite/layers.json"]).layers[0]).not.toHaveProperty("metadata");
    expect(validateStyleMin(JSON.parse(files["maplibre-sprite/style.json"]))).toEqual([]);
    expect(files["maplibre-sprite/README.md"]).toContain("absolute sprite URL");
  });

  it("bounds rendering before the second density pass", async () => {
    let calls = 0;
    await expect(buildSpriteFiles(fragment, [{ imageId: "too-big" }], async () => {
      calls++;
      return { width: 2049, height: 2049, data: new Uint8Array() };
    })).rejects.toThrow(/budget/);
    expect(calls).toBe(1);
  });

  it("exports solid styles with an empty atlas without invoking a renderer", async () => {
    const files = await buildSpriteFiles({ layers: [{ id: "solid", source: "<source>", type: "fill", paint: { "fill-color": "red" } }] }, [],
      () => { throw new Error("must not render"); }, { encodePng: async (image) => image.data });
    expect(JSON.parse(files["maplibre-sprite/sprite.json"])).toEqual({});
    expect(files["maplibre-sprite/sprite.png"]).toHaveLength(4);
    expect(files["maplibre-sprite/sprite@2x.png"]).toHaveLength(16);
  });
});
