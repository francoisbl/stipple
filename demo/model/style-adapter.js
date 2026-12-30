export function createStyleAdapter({
  CARTOGRAPHIC_PRESETS,
  parsePattern,
  createFontDefinition,
  createSvgDefinition,
  effectiveSvgTexture,
  createGeometricDefinition,
  patternFromLegacyDefinition,
  clone,
  DEFAULT_STYLE,
  patternToLegacyDefinition,
  svgMetrics,
}) {
  function canonicalScaleForStyle(style) {
    if (style.fontFill.on) {
      return style.fontFill.scaleMode === "map"
        ? { mode: "map", referenceZoom: style.fontFill.referenceZoom }
        : { mode: "screen" };
    }
    if (style.svgFill.on) {
      return style.svgFill.scaleMode === "map"
        ? { mode: "map", referenceZoom: style.svgFill.referenceZoom }
        : { mode: "screen" };
    }
    return style.geometricScale.mode === "map"
      ? { mode: "map", referenceZoom: style.geometricScale.referenceZoom }
      : { mode: "screen" };
  }

  function canonicalPresetPattern(id, label, style) {
    const preset = CARTOGRAPHIC_PRESETS[style.cartographicPreset];
    if (!preset) throw new TypeError(`Unknown cartographic preset: ${style.cartographicPreset}`);
    const spacing = Math.max(2, style.tile * (preset.spacingRatio ?? 0.5));
    let fill;
    if (preset.family === "glyph") {
      fill = {
        family: "glyph",
        glyph: preset.glyph,
        color: style.patColor,
        size: Math.max(1, style.weight * 2.4),
        rotation: preset.glyph === "diamond" ? 0 : style.angle,
        opacity: 1,
        placement: {
          kind: "lattice",
          tileSize: style.tile,
          spacing: { mode: "explicit", horizontal: spacing, vertical: spacing },
          rowOffset: preset.rowOffset ?? 0,
          columnOffset: preset.columnOffset ?? 0,
          gridAngle: 0,
          positionJitter: 0,
          rotationJitter: 0,
          scaleJitter: 0,
          seed: 1,
        },
      };
    } else {
      fill = {
        family: "line",
        shape: preset.shape,
        color: style.patColor,
        angle: style.angle,
        spacing,
        strokeWidth: style.weight,
        opacity: 1,
        ...(preset.shape === "dashed"
          ? preset.dashStyle === "dotted"
            ? { dash: { length: Math.max(1, style.weight), gap: Math.max(3, spacing * 0.32) } }
            : { dash: { length: Math.max(3, spacing * 0.55), gap: Math.max(2, spacing * 0.3) } }
          : {}),
        ...(preset.shape === "zigzag" || preset.shape === "wave"
          ? { oscillation: { amplitude: Math.max(1.5, spacing * 0.22), wavelength: Math.max(6, spacing * 1.35) } }
          : {}),
      };
    }
    return parsePattern({
      version: 1,
      kind: "pattern",
      id: `${id}-pattern`,
      name: label,
      fill,
      opacity: style.patOpacity,
      ...(style.bg.on ? { background: { color: style.bg.color, opacity: style.bg.opacity } } : {}),
      ...(style.outline.on ? {
        outline: { color: style.outline.color, width: style.outline.width, dash: style.outline.dash },
      } : {}),
      scale: canonicalScaleForStyle(style),
      render: { pixelRatio: style.geometricScale.pixelRatio === "auto" ? "auto" : 1 },
    });
  }

  function styleToCanonicalPattern(id, label, style) {
    const shared = {
      id: `${id}-pattern`,
      name: label,
      opacity: style.patOpacity,
      ...(style.bg.on
        ? { background: { color: style.bg.color, opacity: style.bg.opacity } }
        : {}),
      ...(style.outline.on
        ? {
            outline: {
              color: style.outline.color,
              width: style.outline.width,
              dash: style.outline.dash,
            },
          }
        : {}),
      scale: canonicalScaleForStyle(style),
    };
    if (style.cartographicPreset) return canonicalPresetPattern(id, label, style);
    if (style.pattern === "solid" && !style.fontFill.on && !style.svgFill.on) {
      return parsePattern({
        version: 1,
        kind: "pattern",
        ...shared,
        fill: { family: "solid", color: style.patColor },
        render: {
          pixelRatio: style.geometricScale.pixelRatio === "auto"
            ? "auto"
            : 1,
        },
      });
    }

    let definition;
    if (style.fontFill.on) {
      definition = createFontDefinition(style);
    } else if (style.svgFill.on) {
      definition = createSvgDefinition(
        style,
        effectiveSvgTexture(style, id, style.svgFill.referenceZoom),
      );
    } else {
      definition = createGeometricDefinition(style);
    }
    return patternFromLegacyDefinition(definition, shared);
  }

  function cartographicPresetForFill(fill) {
    if (fill.family === "glyph") {
      if (fill.glyph === "circle") {
        return fill.placement.kind === "lattice" && fill.placement.rowOffset === 0.5
          ? "offset-dots"
          : "dense-dots";
      }
      if (
        fill.glyph === "square" && fill.placement.kind === "lattice" &&
        (fill.placement.rowOffset !== 0 || fill.placement.columnOffset !== 0)
      ) return "brick";
      return ({
        square: "squares",
        diamond: "diamonds",
        plus: "crosses",
        x: "x-marks",
        triangle: "triangles",
        chevron: "chevrons",
      })[fill.glyph] || null;
    }
    if (fill.family !== "line") return null;
    if (fill.shape === "dashed") {
      return fill.dash && fill.dash.length <= fill.dash.gap * 0.4
        ? "dotted-line"
        : "dashed-hatch";
    }
    if (fill.shape === "zigzag") return "zigzag";
    if (fill.shape === "wave") return "wave";
    if (fill.shape !== "straight") return null;
    if (fill.angle === 0) return "horizontal";
    if (Math.abs(fill.angle) === 90) return "vertical";
    if (fill.angle === -45 || fill.angle === 135) return "reverse-diagonal";
    return null;
  }

  function legacyStyleFromCanonicalPattern(value) {
    const pattern = parsePattern(value);
    const style = clone(DEFAULT_STYLE);
    style.patOpacity = pattern.opacity;
    style.bg = pattern.background
      ? { on: true, color: pattern.background.color, opacity: pattern.background.opacity }
      : { ...style.bg, on: false };
    style.outline = pattern.outline
      ? {
          on: true,
          color: pattern.outline.color,
          width: pattern.outline.width,
          dash: pattern.outline.dash,
        }
      : { ...style.outline, on: false };

    const scaleMode = pattern.scale.mode;
    const referenceZoom = pattern.scale.mode === "map" ? pattern.scale.referenceZoom : 12;
    if (pattern.fill.family === "solid") {
      style.pattern = "solid";
      style.patColor = pattern.fill.color;
      style.fontFill.on = false;
      style.svgFill.on = false;
      style.geometricScale = {
        mode: scaleMode,
        referenceZoom,
        pixelRatio: pattern.render.pixelRatio,
      };
      return style;
    }

    const presetId = cartographicPresetForFill(pattern.fill);
    if (presetId) {
      const fill = pattern.fill;
      const preset = CARTOGRAPHIC_PRESETS[presetId];
      style.cartographicPreset = presetId;
      style.patColor = fill.color;
      style.angle = fill.family === "line" ? fill.angle : fill.rotation;
      style.weight = fill.family === "line" ? fill.strokeWidth : fill.size / 2.4;
      style.tile = fill.family === "glyph"
        ? fill.placement.tileSize
        : fill.spacing / (preset.spacingRatio ?? 0.5);
      style.fontFill.on = false;
      style.svgFill.on = false;
      style.geometricScale = {
        mode: scaleMode,
        referenceZoom,
        pixelRatio: pattern.render.pixelRatio,
      };
      return style;
    }

    const definition = patternToLegacyDefinition(pattern);
    if (definition.kind === "geometric") {
      style.pattern = definition.pattern;
      style.patColor = definition.color;
      style.weight = definition.weight;
      style.angle = definition.angle;
      style.tile = definition.size;
      style.fontFill.on = false;
      style.svgFill.on = false;
      style.geometricScale = {
        mode: scaleMode,
        referenceZoom,
        pixelRatio: definition.pixelRatio ?? pattern.render.pixelRatio,
      };
    } else if (definition.kind === "font") {
      style.pattern = "hachures";
      style.patColor = definition.color;
      style.fontFill = {
        ...style.fontFill,
        on: true,
        text: definition.text,
        fontFamily: definition.fontFamily,
        fontSize: definition.fontSize,
        fontWeight: definition.fontWeight,
        fontStyle: definition.fontStyle,
        letterSpacing: definition.letterSpacing,
        horizontalSpacing: definition.horizontalSpacing,
        verticalSpacing: definition.verticalSpacing,
        rotationDeg: definition.rotationDeg,
        stagger: definition.stagger,
        scaleMode,
        referenceZoom,
      };
      style.svgFill.on = false;
    } else {
      style.pattern = "hachures";
      style.svgFill = {
        ...style.svgFill,
        on: true,
        noCut: false,
        sample: "custom",
        customSvg: definition.svg,
        visualSize: definition.stampSize,
        spacing: 100 / Math.sqrt(definition.density),
        distribution: definition.distribution,
        minSpacing: definition.minSpacing,
        positionJitter: definition.positionJitter,
        rotationJitterDeg: definition.rotationJitterDeg,
        scaleJitter: definition.scaleJitter,
        scaleMode,
        referenceZoom,
        seed: definition.seed,
      };
      style.fontFill.on = false;
    }
    return style;
  }

  function legacySequenceValue(value, baseStyle, parameter) {
    if (parameter === "opacity") return value;
    if (parameter === "spacing") {
      if (baseStyle.fontFill.on || baseStyle.svgFill.on) return value;
      if (baseStyle.cartographicPreset) {
        return value / (CARTOGRAPHIC_PRESETS[baseStyle.cartographicPreset]?.spacingRatio ?? 0.5);
      }
      if (baseStyle.pattern === "stipple") return value * Math.sqrt(7);
      if (baseStyle.pattern === "hachures" || baseStyle.pattern === "cross") return value * 2;
      return value;
    }
    if (baseStyle.svgFill.on) return value * svgMetrics(baseStyle.svgFill).opticalScale;
    if (
      baseStyle.cartographicPreset &&
      CARTOGRAPHIC_PRESETS[baseStyle.cartographicPreset]?.family === "glyph" &&
      parameter === "size"
    ) return value / 2.4;
    if (baseStyle.pattern === "stipple" && parameter === "size") return value / 1.2;
    return value;
  }


  return {
    canonicalScaleForStyle,
    canonicalPresetPattern,
    styleToCanonicalPattern,
    cartographicPresetForFill,
    legacyStyleFromCanonicalPattern,
    legacySequenceValue,
  };
}
