import { describe, expect, it, vi } from "vitest";
import { modernCapabilities, installImageCatalog, createDotSdfTile, applyExperimentalBlend } from "../../demo/experiments/modern-maplibre.js";

describe("modern MapLibre experiments", () => {
  it("gates new paint properties and rejects unknown version assumptions", () => {
    const map = { setMissingStyleImageResolver() {}, setGlobalStateProperty() {} };
    expect(modernCapabilities(map, "6.22.0")).toEqual({ resolver: true, globalState: true, sdfFill: true, layerBlend: true });
    expect(modernCapabilities({}, "4.7.1")).toEqual({ resolver: false, globalState: false, sdfFill: false, layerBlend: false });
    expect(modernCapabilities({}, "6.8.0").sdfFill).toBe(true);
    expect(modernCapabilities({}, "6.19.0").layerBlend).toBe(false);
    expect(modernCapabilities(map, "unknown").sdfFill).toBe(false);
    const setPaintProperty = vi.fn();
    expect(applyExperimentalBlend({ setPaintProperty }, "fill", "multiply", { layerBlend: false })).toBe("normal-fallback");
    expect(setPaintProperty).not.toHaveBeenCalled();
  });

  it("deduplicates concurrent async image requests and blocks commits after disposal", async () => {
    let resolve;
    const build = vi.fn(() => new Promise((done) => { resolve = done; }));
    let resolver;
    const map = { hasImage: () => false, addImage: vi.fn(), setMissingStyleImageResolver: vi.fn((value) => { resolver = value; }) };
    const catalog = await installImageCatalog(map, new Map([["known", { build }]]));
    const a = resolver("known"), b = resolver("known");
    await Promise.resolve();
    expect(build).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    await resolver("foreign-image");
    catalog.dispose(); catalog.dispose();
    resolve({ width: 1, height: 1, data: new Uint8Array(4) });
    await a;
    expect(map.addImage).not.toHaveBeenCalled();
    expect(map.setMissingStyleImageResolver).toHaveBeenCalledTimes(2);
  });

  it("preinstalls a catalog on older renderers before layers can use it", async () => {
    const map = { hasImage: () => false, addImage: vi.fn() };
    const build = vi.fn(async () => ({ width: 1, height: 1, data: new Uint8Array(4) }));
    const catalog = await installImageCatalog(map, new Map([["legacy", { build, options: { pixelRatio: 1 } }]]));
    expect(catalog.mode).toBe("eager-fallback");
    expect(map.addImage).toHaveBeenCalledWith("legacy", expect.any(Object), { pixelRatio: 1 });
  });

  it("creates a periodic distance field rather than relabelling RGBA as SDF", () => {
    const tile = createDotSdfTile({ size: 32, pixelRatio: 1, radius: 5 });
    const alpha = (x, y) => tile.data[(y * tile.width + x) * 4 + 3];
    expect(alpha(16, 16)).toBe(255);
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(16, 10)).toBeGreaterThan(0);
    expect(alpha(16, 10)).toBeLessThan(192);
    for (let y = 0; y < 32; y++) expect(alpha(0, y)).toBe(alpha(31, y));
    expect(() => createDotSdfTile({ radius: 40 })).toThrow();
  });
});
