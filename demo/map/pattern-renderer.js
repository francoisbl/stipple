export function createPatternRenderer({
  state,
  PLAYGROUND_STIPPLE_COUNT,
  patternDefinitionId,
  syncPatternTexture,
  map,
  currentStyle,
  rememberActiveStyle,
  installPatternTexture,
  canonicalPresetPattern,
  clone,
  installFontPatternFill,
  scalePatternForZoom,
  SVG_GROUND_SCALE_MAX,
  resolveSvgFillSample,
  toast,
  installSvgPatternFill,
  installSvgIconScatter,
  removePatternLayers,
  showSelection,
  createSvgPatternDefinition,
  FONT_GROUND_SCALE_MAX,
  createFontPatternDefinition,
  getFeatures,
  getFeatureMeta,
  SVG_PATTERN_METRICS,
  polygonLayers,
}) {
  function withOpacity(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  const geomImageId = () => `${state.layer.source}__pat_img`;
  const fontImageId = (id = state.layer.source) => `${id}__font_img`;
  const svgImageId = (id = state.layer.source) => `${id}__svg_img`;
  const ids = () => ({
    src: state.layer.source,
    bg: `${state.layer.source}__bg`,
    pat: `${state.layer.source}__pat`,
    line: `${state.layer.source}__line`,
  });

  function geometricPixelRatio(style) {
    return style.geometricScale.pixelRatio === "1x" ? 1 : undefined;
  }

  function geometricWeight(style, size = style.tile) {
    if (style.geometricScale.mode !== "map") return style.weight;
    const scaled = style.weight * (size / style.tile);
    const readabilityFloor = style.pattern === "stipple" ? 1 : 0.5;
    const readableMinimum = Math.min(style.weight, readabilityFloor);
    return Math.max(readableMinimum, scaled);
  }

  function createGeometricDefinition(style, size = style.tile) {
    const pixelRatio = geometricPixelRatio(style);
    // Stipple variants share one normalized point set in both scale modes.
    // Keeping the count fixed means switching to ground scale does not change
    // the texture at the reference zoom; only its behaviour across zooms does.
    const stippleCount = style.pattern === "stipple"
      ? PLAYGROUND_STIPPLE_COUNT
      : undefined;
    return {
      kind: "geometric",
      pattern: style.pattern,
      size,
      color: style.patColor,
      weight: geometricWeight(style, size),
      angle: style.angle,
      ...(pixelRatio === undefined ? {} : { pixelRatio }),
      ...(stippleCount === undefined ? {} : { stippleCount }),
    };
  }

  function automaticGeometricZoomStops(style) {
    // Eight pixels is the smallest tile that can still reproduce the same
    // normalized point/line geometry cleanly at 1x. Above the reference zoom,
    // keep exact powers of two for as long as the image atlas remains cheap.
    const minimumTile = Math.min(style.tile, 8);
    const maximumTile = 256;
    const firstZoom = Math.max(
      0,
      Math.floor(style.geometricScale.referenceZoom + Math.log2(minimumTile / style.tile)),
    );
    const lastZoom = Math.min(
      22,
      Math.max(
        firstZoom,
        Math.ceil(style.geometricScale.referenceZoom + Math.log2(maximumTile / style.tile)),
      ),
    );
    const stops = [];
    for (let zoom = firstZoom; zoom <= lastZoom; zoom++) {
      stops.push({
        zoom,
        tile: Math.max(
          minimumTile,
          Math.min(maximumTile, style.tile * 2 ** (zoom - style.geometricScale.referenceZoom)),
        ),
      });
    }
    return stops;
  }

  function geometricZoomStops(style) {
    return automaticGeometricZoomStops(style);
  }

  function createGeometricZoomVariants(style) {
    return geometricZoomStops(style).map((stop) => {
      const definition = createGeometricDefinition(style, stop.tile);
      return {
        zoom: stop.zoom,
        imageId: patternDefinitionId(definition),
        definition,
      };
    });
  }

  function liveGeometricZoomVariants(style, id) {
    return createGeometricZoomVariants(style).map((variant) => ({
      ...variant,
      imageId: `${id}__pat_img_z${variant.zoom}`,
    }));
  }

  function installGeometricDefinition(imageId, definition) {
    syncPatternTexture(map, {
      imageId,
      pattern: definition.pattern,
      size: definition.size,
      color: definition.color,
      weight: definition.weight,
      angle: definition.angle,
      pixelRatio: definition.pixelRatio,
      stippleCount: definition.stippleCount,
      stippleLayout: definition.stippleLayout,
    });
  }

  function syncGeomTexture() {
    if (!state.layer || (state.pattern === "solid" && !state.cartographicPreset) || state.fontFill.on || state.svgFill.on) return;
    const style = currentStyle();
    const layerId = `${state.layer.source}__pat`;
    if (style.cartographicPreset) {
      syncCanonicalTextureForFeature(state.layer.source, style);
      rememberActiveStyle();
      return;
    }
    if (style.geometricScale.mode === "map") {
      const variants = liveGeometricZoomVariants(style, state.layer.source);
      variants.forEach(({ imageId, definition }) => installGeometricDefinition(imageId, definition));
      if (polygonLayers.getLayer(layerId)) {
        polygonLayers.setPaintProperty(layerId, "fill-pattern", zoomPatternExpression(variants));
      }
    } else {
      installGeometricDefinition(geomImageId(), createGeometricDefinition(style));
      if (polygonLayers.getLayer(layerId)) {
        polygonLayers.setPaintProperty(layerId, "fill-pattern", geomImageId());
      }
    }
    rememberActiveStyle();
  }

  async function syncCanonicalTextureForFeature(id, style) {
    const variants = style.geometricScale.mode === "map"
      ? liveCanonicalZoomVariants(style, id)
      : [];
    const imageId = `${id}__pat_img`;
    if (variants.length) {
      await Promise.all(variants.map((variant) => installPatternTexture(map, {
        imageId: variant.imageId,
        pattern: variant.pattern,
      })));
    } else {
      const pattern = canonicalPresetPattern(id, getFeatureMeta()[id]?.label || id, style);
      await installPatternTexture(map, { imageId, pattern });
    }
    const layerId = `${id}__pat`;
    if (polygonLayers.getLayer(layerId)) {
      polygonLayers.setPaintProperty(
        layerId,
        "fill-pattern",
        variants.length ? zoomPatternExpression(variants) : imageId,
      );
      polygonLayers.setPaintProperty(layerId, "fill-opacity", style.patOpacity);
    }
  }

  function liveCanonicalZoomVariants(style, id) {
    return geometricZoomStops(style).map(({ zoom, tile }) => {
      const scaledStyle = clone(style);
      scaledStyle.tile = tile;
      scaledStyle.weight = geometricWeight(style, tile);
      return {
        zoom,
        imageId: `${id}__pat_img_z${zoom}`,
        pattern: canonicalPresetPattern(id, getFeatureMeta()[id]?.label || id, scaledStyle),
      };
    });
  }

  function fontPatternOptions(id, style, imageId = fontImageId(id), fontFill = style.fontFill) {
    return {
      imageId,
      ...fontFill,
      color: style.patColor,
    };
  }

  async function syncFontTextureForFeature(id, style) {
    const mapScale = style.fontFill.scaleMode === "map";
    const variants = mapScale ? liveFontZoomVariants(style, id) : [];
    if (mapScale) {
      await Promise.all(variants.map(({ imageId, definition }) => {
        const { kind: _kind, ...fontFill } = definition;
        return installFontPatternFill(map, fontPatternOptions(id, style, imageId, fontFill));
      }));
    } else {
      await installFontPatternFill(map, fontPatternOptions(id, style));
    }
    const layerId = `${id}__pat`;
    if (polygonLayers.getLayer(layerId)) {
      polygonLayers.setPaintProperty(
        layerId,
        "fill-pattern",
        mapScale ? zoomPatternExpression(variants) : fontImageId(id),
      );
      polygonLayers.setPaintProperty(layerId, "fill-opacity", style.patOpacity);
    }
  }

  let fontFillSyncTimer = 0;
  function syncFontFill() {
    clearTimeout(fontFillSyncTimer);
    fontFillSyncTimer = setTimeout(async () => {
      if (!state.layer || !state.fontFill.on) return;
      await syncFontTextureForFeature(state.layer.source, currentStyle());
      rememberActiveStyle();
    }, 40);
  }

  function svgMetrics(svgFill) {
    return SVG_PATTERN_METRICS[svgFill.sample] || {
      opticalScale: 1,
      minReadableSize: 12,
    };
  }

  function effectiveSvgTexture(style, id, zoom = map.getZoom()) {
    const metrics = svgMetrics(style.svgFill);
    return scalePatternForZoom({
      mode: style.svgFill.scaleMode,
      zoom,
      referenceZoom: style.svgFill.referenceZoom,
      visualSize: style.svgFill.visualSize,
      spacing: style.svgFill.spacing,
      opticalScale: metrics.opticalScale,
      minReadableSize: metrics.minReadableSize,
      maxVisualSize: Math.max(style.svgFill.visualSize, SVG_GROUND_SCALE_MAX),
      maxSpacingAtReadableFloorRatio: 2,
    });
  }

  async function syncSvgTextureForFeature(id, style) {
    const svg = resolveSvgFillSample(style.svgFill, style.patColor);
    if (!svg) return toast("Paste a custom SVG first");
    const effective = effectiveSvgTexture(style, id);
    const options = {
      imageId: svgImageId(id), svg,
      stampSize: effective.stampSize,
      density: effective.density,
      distribution: style.svgFill.distribution,
      minSpacing: style.svgFill.minSpacing * effective.scale,
      positionJitter: style.svgFill.positionJitter,
      rotationJitterDeg: style.svgFill.rotationJitterDeg,
      scaleJitter: style.svgFill.scaleJitter,
      seed: style.svgFill.seed,
    };
    // Screen-sized clipped fills keep one stable image for the lifetime of the
    // layer, just like font and geometric fills.
    await installSvgPatternFill(map, options);
    const layerId = `${id}__pat`;
    if (polygonLayers.getLayer(layerId)) {
      polygonLayers.setPaintProperty(layerId, "fill-opacity", style.patOpacity);
    }
  }

  function liveSvgZoomVariants(style, id) {
    return createSvgZoomVariants(style).map((variant) => ({
      ...variant,
      // Keep a bounded set of image names in the live workshop. Definitions
      // change while sliders move, so content-addressed ids would otherwise
      // leave every intermediate texture in MapLibre's image atlas.
      imageId: `${svgImageId(id)}_z${variant.zoom}`,
    }));
  }

  async function syncSvgGroundScaleForFeature(id, style) {
    const variants = liveSvgZoomVariants(style, id);
    // MapLibre cross-fades pattern images around integer zooms. Preloading the
    // neighbouring sizes lets ground-scaled motifs grow continuously instead
    // of replacing one raster abruptly after moveend.
    await Promise.all(variants.map(({ imageId, definition }) => {
      const { kind: _kind, ...options } = definition;
      return installSvgPatternFill(map, { imageId, ...options });
    }));
    const layerId = `${id}__pat`;
    if (polygonLayers.getLayer(layerId)) {
      polygonLayers.setPaintProperty(layerId, "fill-pattern", zoomPatternExpression(variants));
      polygonLayers.setPaintProperty(layerId, "fill-opacity", style.patOpacity);
    }
    rememberActiveStyle();
  }

  async function syncSvgTexture() {
    if (!state.layer) return;
    await syncSvgTextureForFeature(state.layer.source, currentStyle());
    rememberActiveStyle();
  }

  // Optional symbol placement for users who prefer complete motifs at edges.
  const svgIconScatterIds = (id = state.layer.source, svgFill = state.svgFill) => ({
    source: `${id}__svgscatter`,
    layer: `${id}__svgscatter_layer`,
    icon: `${id}__svg_icon_${svgFill.sample}`,
  });

  async function syncSvgIconScatterForFeature(id, style) {
    const svg = resolveSvgFillSample(style.svgFill, style.patColor);
    if (!svg) return toast("Paste a custom SVG first");
    const { source, layer, icon } = svgIconScatterIds(id, style.svgFill);
    const polygon = getFeatures()[id].features[0].geometry;
    const effective = effectiveSvgTexture(style, id);
    await installSvgIconScatter(map, {
      sourceId: source, layerId: layer, iconId: icon, polygon, svg,
      size: effective.stampSize,
      density: effective.density,
      seed: style.svgFill.seed,
      distribution: style.svgFill.distribution,
      minSpacing: style.svgFill.minSpacing * effective.scale,
      positionJitter: style.svgFill.positionJitter,
      rotationJitterDeg: style.svgFill.rotationJitterDeg,
      scaleJitter: style.svgFill.scaleJitter,
      opacity: style.patOpacity,
      scaleMode: style.svgFill.scaleMode,
      edgeClearance: true,
    });
  }

  let svgScatterSyncPending = false;
  let svgScatterSyncPromise = null;
  function syncSvgIconScatter() {
    svgScatterSyncPending = true;
    if (svgScatterSyncPromise) return svgScatterSyncPromise;
    svgScatterSyncPromise = (async () => {
      try {
        while (svgScatterSyncPending) {
          svgScatterSyncPending = false;
          if (!state.layer) continue;
          await syncSvgIconScatterForFeature(state.layer.source, currentStyle());
          rememberActiveStyle();
        }
      } finally {
        svgScatterSyncPromise = null;
      }
    })();
    return svgScatterSyncPromise;
  }

  function removeSvgIconScatter() {
    if (!state.layer) return;
    const { source, layer } = svgIconScatterIds();
    if (map.getLayer(layer)) map.removeLayer(layer);
    if (map.getSource(source)) map.removeSource(source);
  }

  let svgFillSyncTimer = 0;
  function syncSvgFill() {
    clearTimeout(svgFillSyncTimer);
    svgFillSyncTimer = setTimeout(() => {
      if (state.svgFill.noCut) syncSvgIconScatter();
      else if (state.svgFill.scaleMode === "map" && state.layer) {
        syncSvgGroundScaleForFeature(state.layer.source, currentStyle());
      } else syncSvgTexture();
    }, 40);
  }

  // Style layers for the selected polygon.
  function rebuildPolygonLayers(id) {
    const bg = `${id}__bg`, pat = `${id}__pat`, line = `${id}__line`;

    if (state.bg.on) {
      polygonLayers.addLayer({ id: bg, type: "fill", source: id, paint: { "fill-color": state.bg.color, "fill-opacity": state.bg.opacity } });
    }

    if (state.fontFill.on) {
      const style = currentStyle();
      const variants = style.fontFill.scaleMode === "map"
        ? liveFontZoomVariants(style, id)
        : [];
      syncFontTextureForFeature(id, style);
      polygonLayers.addLayer({
        id: pat,
        type: "fill",
        source: id,
        paint: {
          "fill-pattern": variants.length
            ? zoomPatternExpression(variants)
            : fontImageId(id),
          "fill-opacity": state.patOpacity,
        },
      });
    } else if (state.svgFill.on && state.svgFill.noCut) {
      syncSvgIconScatterForFeature(id, currentStyle());
    } else if (state.svgFill.on && state.svgFill.scaleMode === "map") {
      const style = currentStyle();
      const variants = liveSvgZoomVariants(style, id);
      syncSvgGroundScaleForFeature(id, style);
      polygonLayers.addLayer({
        id: pat,
        type: "fill",
        source: id,
        paint: {
          "fill-pattern": zoomPatternExpression(variants),
          "fill-opacity": state.patOpacity,
        },
      });
    } else if (state.svgFill.on) {
      syncSvgTextureForFeature(id, currentStyle());
      polygonLayers.addLayer({
        id: pat,
        type: "fill",
        source: id,
        paint: { "fill-pattern": svgImageId(id), "fill-opacity": state.patOpacity },
      });
    } else if (state.cartographicPreset) {
      const style = currentStyle();
      const variants = style.geometricScale.mode === "map"
        ? liveCanonicalZoomVariants(style, id)
        : [];
      syncCanonicalTextureForFeature(id, style);
      polygonLayers.addLayer({
        id: pat,
        type: "fill",
        source: id,
        paint: {
          "fill-pattern": variants.length ? zoomPatternExpression(variants) : geomImageId(),
          "fill-opacity": state.patOpacity,
        },
      });
    } else if (state.pattern === "solid") {
      polygonLayers.addLayer({ id: pat, type: "fill", source: id, paint: { "fill-color": state.patColor, "fill-opacity": state.patOpacity } });
    } else if (state.geometricScale.mode === "map") {
      const style = currentStyle();
      const variants = liveGeometricZoomVariants(style, id);
      variants.forEach(({ imageId, definition }) => installGeometricDefinition(imageId, definition));
      polygonLayers.addLayer({
        id: pat,
        type: "fill",
        source: id,
        paint: {
          "fill-pattern": zoomPatternExpression(variants),
          "fill-opacity": state.patOpacity,
        },
      });
    } else {
      syncGeomTexture();
      polygonLayers.addLayer({ id: pat, type: "fill", source: id, paint: { "fill-pattern": geomImageId(), "fill-opacity": state.patOpacity } });
    }

    if (state.outline.on) {
      polygonLayers.addLayer({
        id: line, type: "line", source: id,
        paint: { "line-color": state.outline.color, "line-width": state.outline.width, ...(state.outline.dash.length ? { "line-dasharray": state.outline.dash } : {}) },
      });
    }
  }

  // Rebuild the style layers of the selected test feature.
  function rebuildLayers() {
    if (!state.layer) return;
    const id = state.layer.source;
    removePatternLayers(id);
    rebuildPolygonLayers(id);
    rememberActiveStyle();
    showSelection(id);
  }

  // Lightweight paint updates for sliders (no layer rebuild).
  function repaint() {
    if (!state.layer) return;
    const { bg, pat, line } = ids();
    if (polygonLayers.getLayer(pat)) {
      polygonLayers.setPaintProperty(pat, "fill-opacity", state.patOpacity);
      if (!state.fontFill.on && !state.svgFill.on && !state.cartographicPreset && state.pattern === "solid") {
        polygonLayers.setPaintProperty(pat, "fill-color", state.patColor);
      }
    }
    if (polygonLayers.getLayer(bg)) {
      polygonLayers.setPaintProperty(bg, "fill-color", state.bg.color);
      polygonLayers.setPaintProperty(bg, "fill-opacity", state.bg.opacity);
    }
    if (polygonLayers.getLayer(line)) {
      polygonLayers.setPaintProperty(line, "line-color", state.outline.color);
      polygonLayers.setPaintProperty(line, "line-width", state.outline.width);
    }
    const scatterLayer = `${state.layer.source}__svgscatter_layer`;
    if (map.getLayer(scatterLayer)) {
      map.setPaintProperty(scatterLayer, "icon-opacity", state.patOpacity);
    }
    rememberActiveStyle();
  }

  function createSvgDefinition(style, effective) {
    const svg = resolveSvgFillSample(style.svgFill, style.patColor);
    return createSvgPatternDefinition({
      svg: svg || "<!-- paste a custom SVG in the panel first -->",
      stampSize: effective.stampSize,
      density: effective.density,
      distribution: style.svgFill.distribution,
      minSpacing: style.svgFill.minSpacing * effective.scale,
      positionJitter: style.svgFill.positionJitter,
      rotationJitterDeg: style.svgFill.rotationJitterDeg,
      scaleJitter: style.svgFill.scaleJitter,
      seed: style.svgFill.seed,
    });
  }

  function effectiveFontFill(style, zoom = map.getZoom()) {
    const source = style.fontFill;
    const maximumFontSize = Math.max(source.fontSize, FONT_GROUND_SCALE_MAX);
    const effective = scalePatternForZoom({
      mode: source.scaleMode,
      zoom,
      referenceZoom: source.referenceZoom,
      visualSize: source.fontSize,
      spacing: source.fontSize + Math.max(source.horizontalSpacing, source.verticalSpacing),
      minReadableSize: 8,
      maxVisualSize: maximumFontSize,
    });
    const atReadableFloor = effective.rawVisualSize <= effective.visualSize;
    const gapLimit = effective.visualSize * 0.2;
    const scaled = (value) => value * effective.scale;
    return {
      ...source,
      fontSize: effective.visualSize,
      letterSpacing: scaled(source.letterSpacing),
      horizontalSpacing: atReadableFloor
        ? Math.min(scaled(source.horizontalSpacing), gapLimit)
        : scaled(source.horizontalSpacing),
      verticalSpacing: atReadableFloor
        ? Math.min(scaled(source.verticalSpacing), gapLimit)
        : scaled(source.verticalSpacing),
    };
  }

  function createFontDefinition(style, fontFill = style.fontFill) {
    return createFontPatternDefinition({
      ...fontFill,
      color: style.patColor,
    });
  }

  function createFontZoomVariants(style) {
    const source = style.fontFill;
    const minimumFontSize = Math.min(source.fontSize, 8);
    const maximumFontSize = Math.max(source.fontSize, FONT_GROUND_SCALE_MAX);
    const firstZoom = Math.max(
      0,
      Math.floor(source.referenceZoom + Math.log2(minimumFontSize / source.fontSize)),
    );
    const lastZoom = Math.min(
      22,
      Math.max(
        firstZoom,
        Math.ceil(source.referenceZoom + Math.log2(maximumFontSize / source.fontSize)),
      ),
    );
    const variants = [];
    for (let zoom = firstZoom; zoom <= lastZoom; zoom++) {
      const definition = createFontDefinition(style, effectiveFontFill(style, zoom));
      variants.push({
        zoom,
        imageId: patternDefinitionId(definition),
        definition,
      });
    }
    return variants;
  }

  function liveFontZoomVariants(style, id) {
    return createFontZoomVariants(style).map((variant) => ({
      ...variant,
      imageId: `${fontImageId(id)}_z${variant.zoom}`,
    }));
  }

  function createSvgZoomVariants(style) {
    const metrics = svgMetrics(style.svgFill);
    const maximumVisualSize = Math.max(style.svgFill.visualSize, SVG_GROUND_SCALE_MAX);
    const minimumVisualSize = Math.min(
      style.svgFill.visualSize,
      metrics.minReadableSize,
    );
    const firstZoom = Math.max(
      0,
      Math.floor(
        style.svgFill.referenceZoom +
        Math.log2(minimumVisualSize / style.svgFill.visualSize),
      ),
    );
    const lastZoom = Math.min(
      22,
      Math.max(
        firstZoom,
        Math.ceil(
          style.svgFill.referenceZoom +
          Math.log2(maximumVisualSize / style.svgFill.visualSize),
        ),
      ),
    );
    const variants = [];
    for (let zoom = firstZoom; zoom <= lastZoom; zoom++) {
      const effective = scalePatternForZoom({
        mode: "map",
        zoom,
        referenceZoom: style.svgFill.referenceZoom,
        visualSize: style.svgFill.visualSize,
        spacing: style.svgFill.spacing,
        opticalScale: metrics.opticalScale,
        minReadableSize: metrics.minReadableSize,
        maxVisualSize: maximumVisualSize,
        maxSpacingAtReadableFloorRatio: 2,
      });
      const definition = createSvgDefinition(style, effective);
      variants.push({
        zoom,
        imageId: patternDefinitionId(definition),
        definition,
      });
    }
    return variants;
  }

  function zoomPatternExpression(variants) {
    return [
      "step",
      ["zoom"],
      variants[0].imageId,
      ...variants.slice(1).flatMap((variant) => [variant.zoom, variant.imageId]),
    ];
  }


  return {
    withOpacity,
    geomImageId,
    fontImageId,
    svgImageId,
    ids,
    geometricPixelRatio,
    geometricWeight,
    createGeometricDefinition,
    automaticGeometricZoomStops,
    geometricZoomStops,
    createGeometricZoomVariants,
    liveGeometricZoomVariants,
    installGeometricDefinition,
    syncGeomTexture,
    syncCanonicalTextureForFeature,
    liveCanonicalZoomVariants,
    fontPatternOptions,
    syncFontTextureForFeature,
    syncFontFill,
    svgMetrics,
    effectiveSvgTexture,
    syncSvgTextureForFeature,
    liveSvgZoomVariants,
    syncSvgGroundScaleForFeature,
    syncSvgTexture,
    svgIconScatterIds,
    syncSvgIconScatterForFeature,
    syncSvgIconScatter,
    removeSvgIconScatter,
    syncSvgFill,
    rebuildPolygonLayers,
    rebuildLayers,
    repaint,
    createSvgDefinition,
    effectiveFontFill,
    createFontDefinition,
    createFontZoomVariants,
    liveFontZoomVariants,
    createSvgZoomVariants,
    zoomPatternExpression,
  };
}
