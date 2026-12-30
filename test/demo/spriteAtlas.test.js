import { describe, expect, it } from "vitest";
import { copySpriteTile, packSpriteAtlas, resizePeriodicTile } from "../../demo/io/sprite-atlas.js";

const tile = (width, height, color = [20, 40, 60, 255]) => ({
  width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => color[i % 4]),
});
const pixel = (image, x, y) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x + 1) * 4)];

describe("standard sprite atlas", () => {
  it("packs deterministically without overlapping images or their gutters", () => {
    const entries = [
      { id: "wide", tile: tile(13, 3) }, { id: "tall", tile: tile(3, 15) },
      { id: "square", tile: tile(7, 7) }, { id: "other", tile: tile(7, 7) },
    ];
    const atlas = packSpriteAtlas(entries, { maxSize: 64 });
    expect(packSpriteAtlas([...entries].reverse(), { maxSize: 64 })).toEqual(atlas);
    const occupied = new Set();
    for (const { id, tile: input } of entries) {
      const box = atlas.index[id];
      expect(box).toMatchObject({ width: input.width, height: input.height, pixelRatio: 1, sdf: false });
      for (let y = box.y - 1; y <= box.y + box.height; y++) {
        for (let x = box.x - 1; x <= box.x + box.width; x++) {
          expect(x).toBeLessThan(atlas.image.width);
          expect(y).toBeLessThan(atlas.image.height);
          expect(occupied.has(`${x},${y}`)).toBe(false);
          occupied.add(`${x},${y}`);
        }
      }
    }
  });

  it("preserves pixels and wraps both edges and corners into padding", () => {
    const input = { width: 2, height: 2, data: new Uint8Array([
      255, 0, 0, 255, 0, 255, 0, 255,
      0, 0, 255, 128, 255, 255, 0, 0,
    ]) };
    const atlas = packSpriteAtlas([{ id: "pattern", tile: input }]);
    for (let y = -1; y <= 2; y++) for (let x = -1; x <= 2; x++) {
      expect(pixel(atlas.image, x + 1, y + 1)).toEqual(pixel(input, (x + 2) % 2, (y + 2) % 2));
    }
  });

  it("supports retina gutters wider than a one-pixel tile", () => {
    const image = tile(8, 8, [0, 0, 0, 0]);
    copySpriteTile(image, tile(1, 1), 2, 2, 2);
    expect(pixel(image, 0, 0)).toEqual([20, 40, 60, 255]);
    expect(pixel(image, 4, 4)).toEqual([20, 40, 60, 255]);
    expect(pixel(image, 5, 5)).toEqual([0, 0, 0, 0]);
  });

  it("represents a texture-free design with an empty index and transparent PNG input", () => {
    const atlas = packSpriteAtlas([]);
    expect(atlas.index).toEqual({});
    expect(atlas.image).toEqual(tile(1, 1, [0, 0, 0, 0]));
  });

  it("rejects malformed, duplicate and oversized input before allocating an atlas", () => {
    expect(() => packSpriteAtlas([{ id: "bad", tile: { ...tile(2, 2), width: 1.5 } }])).toThrow(/integer/);
    expect(() => packSpriteAtlas([{ id: "bad", tile: { ...tile(2, 2), data: new Uint8Array(2) } }])).toThrow(/RGBA/);
    expect(() => packSpriteAtlas([{ id: "a", tile: tile(1, 1) }, { id: "a", tile: tile(1, 1) }])).toThrow(/unique/);
    expect(() => packSpriteAtlas([{ id: "big", tile: tile(63, 1) }], { maxSize: 64 })).toThrow(/individual PNG/);
    expect(() => packSpriteAtlas(Array.from({ length: 5 }, (_, i) => ({ id: String(i), tile: tile(3, 3) })), { maxSize: 8 })).toThrow(/budget/);
    expect(() => packSpriteAtlas([], { maxSize: 100 })).toThrow(/Invalid/);
    expect(() => packSpriteAtlas(Array(1025))).toThrow(/1,024/);
  });

  it("resizes periodic tiles in premultiplied alpha without introducing dark fringes", () => {
    const input = { width: 2, height: 1, data: new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0]) };
    const result = resizePeriodicTile(input, 4, 2);
    expect(pixel(result, 0, 0)).toEqual([255, 0, 0, 191]);
    expect(pixel(result, 3, 1)).toEqual([255, 0, 0, 64]);
    expect(resizePeriodicTile(input, 2, 1)).toBe(input);
    expect(() => resizePeriodicTile(input, 0, 2)).toThrow(/Invalid/);
  });
});
