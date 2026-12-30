import { describe, expect, it } from "vitest";
import { parsePattern } from "../../src/model/pattern";
import { createStyleAdapter } from "../../demo/model/style-adapter.js";

const defaults = {
  pattern: "solid", cartographicPreset: null,
  patColor: "#1f4e79", patOpacity: 0.7, tile: 32, weight: 2, angle: 45,
  bg: { on: true, color: "#ffffff", opacity: 0.5 },
  outline: { on: true, color: "#000000", width: 1.5, dash: [] },
  geometricScale: { mode: "map", referenceZoom: 10, pixelRatio: "auto" },
  fontFill: { on: false }, svgFill: { on: false },
};
const adapter = createStyleAdapter({
  CARTOGRAPHIC_PRESETS: { wave: { family: "line", shape: "wave" } },
  parsePattern, clone: structuredClone, DEFAULT_STYLE: defaults,
});

describe("playground style adapter", () => {
  it("round-trips solid fills with appearance and map scale", () => {
    const pattern = adapter.styleToCanonicalPattern("test", "Test", defaults);
    const restored = adapter.legacyStyleFromCanonicalPattern(pattern);
    expect(restored).toMatchObject(defaults);
    expect(defaults.pattern).toBe("solid");
  });

  it("round-trips a curved line preset and its spacing", () => {
    const style = { ...defaults, pattern: "hachures", cartographicPreset: "wave" };
    const pattern = adapter.styleToCanonicalPattern("wave", "Wave", style);
    expect(pattern.fill).toMatchObject({ family: "line", shape: "wave", spacing: 16 });
    const restored = adapter.legacyStyleFromCanonicalPattern(pattern);
    expect(restored).toMatchObject({ cartographicPreset: "wave", tile: 32, weight: 2 });
    expect(adapter.styleToCanonicalPattern("wave", "Wave", restored)).toEqual(pattern);
  });

  it("rejects malformed configuration before changing editor state", () => {
    expect(() => adapter.legacyStyleFromCanonicalPattern({ kind: "pattern" })).toThrow();
    expect(defaults.patColor).toBe("#1f4e79");
  });
});
