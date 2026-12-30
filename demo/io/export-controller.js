import { tileImageToPng } from "./png.js";
import { buildSpriteFiles, collectSpriteRegistrations } from "./sprite-export.js";

export function installExportController({
  $,
  toast,
  state,
  sequenceState,
  FEATURE_STYLES,
  clone,
  makeTile,
  createFontPatternTile,
  createSvgScatterTile,
  createPatternTile,
  PATTERN_METADATA_KEY,
  CANONICAL_PATTERN_METADATA_KEY,
  buildExportedStyle,
  currentPatternSet,
  currentGraduatedConfig,
  currentStyle,
  styleToCanonicalPattern,
  rememberActiveStyle,
  loadCanonicalPatternSet,
  loadCanonicalPatternSequence,
  loadCanonicalPattern,
  loadStyle,
  applyStateToUI,
  rebuildLayers,
  getDesignContext,
  getSequenceBaseStyle,
}) {
  // Export / config

  const STATIC_PIXEL_RATIO = 2;

  async function renderStaticTile(registration, pixelRatio) {
    if (registration.pattern) return createPatternTile(registration.pattern, { pixelRatio });
    const definition = registration.definition;
    if (definition.kind === "font") return createFontPatternTile({ imageId: "static-pattern", ...definition, pixelRatio });
    if (definition.kind === "svg") return createSvgScatterTile({ imageId: "static-pattern", ...definition, pixelRatio });
    if (definition.kind === "geometric") return makeTile(
      definition.pattern, definition.size, definition.color, definition.weight, definition.angle,
      { pixelRatio, stippleCount: definition.stippleCount, stippleLayout: definition.stippleLayout },
    );
    throw new Error("Unsupported static pattern definition");
  }

  async function buildStaticPatternPng(definition) {
    return tileImageToPng(await renderStaticTile({ definition },
      definition.kind === "geometric" ? definition.pixelRatio ?? STATIC_PIXEL_RATIO : STATIC_PIXEL_RATIO));
  }

  async function buildStaticCanonicalPatternPng(pattern) {
    return tileImageToPng(await renderStaticTile({ pattern }, STATIC_PIXEL_RATIO));
  }

  function buildStaticStyle(fragment) {
    fragment = clone(fragment);
    for (const layer of fragment.layers) {
      delete layer.metadata;
    }
    return fragment;
  }

  function buildStaticIntegration() {
    return `const styleUrl = new URL("./style.json", import.meta.url);
  const imagesUrl = new URL("./images.json", import.meta.url);

  export async function addPatternFill(map, {
  sourceId,
  sourceLayer = null,
  beforeId,
  }) {
  if (!map.getSource(sourceId)) {
    throw new Error(\`MapLibre source "\${sourceId}" was not found\`);
  }

  const response = await fetch(styleUrl);
  if (!response.ok) throw new Error("Pattern style could not be loaded");
  const fragment = await response.json();
  const imagesResponse = await fetch(imagesUrl);
  if (!imagesResponse.ok) throw new Error("Pattern image index could not be loaded");
  const images = await imagesResponse.json();
  for (const [imageId, descriptor] of Object.entries(images)) {
    if (!map.hasImage(imageId)) {
      const relativeUrl = typeof descriptor === "string" ? descriptor : descriptor.path;
      const pixelRatio = typeof descriptor === "string" ? 2 : descriptor.pixelRatio;
      const imageUrl = new URL(relativeUrl, imagesUrl);
      const loaded = await map.loadImage(imageUrl.href);
      map.addImage(imageId, loaded.data || loaded, { pixelRatio });
    }
  }

  const insertionPoint = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  for (const exportedLayer of fragment.layers) {
    const layer = { ...exportedLayer };
    layer.id = layer.id.replace("<source>", sourceId);
    layer.source = sourceId;

    if (sourceLayer) {
      layer["source-layer"] = sourceLayer;
    } else {
      delete layer["source-layer"];
    }

    map.addLayer(layer, insertionPoint);
  }
  }
  `;
  }

  function buildStaticReadme() {
    return `# MapLibre pattern fill

  This bundle contains a static copy of the pattern designed in
  Stipple. It does not require the plugin at runtime.

  ## Files

  - style.json: background, pattern and outline layers
  - images.json: image identifiers used by the style
  - patterns/: repeating images rendered at 2x resolution
  - integration.js: loads every required image and adds the layers

  ## Use

  Keep the three files together in your application, then import the helper:

  \`\`\`js
  import { addPatternFill } from "./maplibre-pattern-fill/integration.js";

  const install = () => addPatternFill(map, {
  sourceId: "my-polygons",
  sourceLayer: null,
  beforeId: undefined,
  });

  if (map.isStyleLoaded()) install();
  else map.once("load", install);
  \`\`\`

  Set sourceId to an existing polygon source in your map.

  Keep sourceLayer as null for GeoJSON. For a vector tile source, use the name
  of its source-layer. Set beforeId when the fill should appear below an existing
  label or symbol layer.
  `;
  }

  async function downloadStaticBundle() {
    if (exportContainsWholeSymbolPlacement()) {
      throw new Error("Whole-symbol placement needs live geometry and cannot be exported as a repeating PNG");
    }

    const exported = buildExportedStyle();
    const registrations = [];
    for (const layer of exported.layers) {
      const legacy = layer.metadata?.[PATTERN_METADATA_KEY];
      if (legacy) {
        registrations.push(
          { imageId: legacy.imageId, definition: legacy.definition },
          ...(legacy.variants || []),
        );
      }
      const canonical = layer.metadata?.[CANONICAL_PATTERN_METADATA_KEY];
      if (canonical) registrations.push(...canonical.patterns);
    }
    const unique = new Map(registrations.map((item) => [item.imageId, item]));
    const images = {};
    const files = {
      "maplibre-pattern-fill/style.json": JSON.stringify(buildStaticStyle(exported), null, 2),
      "maplibre-pattern-fill/integration.js": buildStaticIntegration(),
      "maplibre-pattern-fill/README.md": buildStaticReadme(),
    };
    for (const [imageId, registration] of unique) {
      const path = `patterns/${imageId}.png`;
      const png = registration.pattern
        ? await buildStaticCanonicalPatternPng(registration.pattern)
        : await buildStaticPatternPng(registration.definition);
      images[imageId] = {
        path,
        pixelRatio: registration.definition?.kind === "geometric"
          ? registration.definition.pixelRatio ?? STATIC_PIXEL_RATIO
          : STATIC_PIXEL_RATIO,
      };
      files[`maplibre-pattern-fill/${path}`] =
        new Uint8Array(await png.arrayBuffer());
    }
    files["maplibre-pattern-fill/images.json"] =
      JSON.stringify(images, null, 2);
    const zip = window.createStoredZip(files);
    const url = URL.createObjectURL(zip);
    const link = document.createElement("a");
    link.href = url;
    link.download = "maplibre-pattern-fill.zip";
    link.click();
    URL.revokeObjectURL(url);
  }

  function buildIntegrationSnippet() {
    const pattern = JSON.stringify({ layers: buildExportedStyle().layers }, null, 2);
    const propertyNote = getDesignContext() === "set"
      ? '// Each feature should have a "category" property matching a PatternSet key.\n'
      : getDesignContext() === "sequence"
        ? '// Each feature should have a zero-based "step" property.\n'
        : "";
    return `// Put this import at the top of the module that creates your map.
  // Install the package first with: npm install stipple-maplibre
  import { addPatternFill } from "stipple-maplibre";

  ${propertyNote}const pattern = ${pattern};

  // Put this after the source has been added to the map.
  await addPatternFill(map, {
    sourceId: "my-polygons",
    sourceLayer: null, // Keep null for GeoJSON; use the source-layer for vector tiles.
    pattern,
  });
  `;
  }

  async function downloadSpriteBundle() {
    if (exportContainsWholeSymbolPlacement()) {
      throw new Error("Whole-symbol placement needs live geometry and cannot be exported as a repeating sprite");
    }
    const context = getDesignContext();
    const config = context === "set" ? currentPatternSet() : context === "sequence" ? currentGraduatedConfig() : null;
    const properties = context === "set"
      ? config.entries.map(({ key }) => ({ category: key }))
      : context === "sequence"
        ? config.kind === "pattern-set"
          ? config.entries.map(({ key }) => ({ step: key }))
          : Array.from({ length: config.steps }, (_, step) => ({ step }))
        : [{}];
    const fragment = buildExportedStyle();
    const registrations = collectSpriteRegistrations(fragment, PATTERN_METADATA_KEY, CANONICAL_PATTERN_METADATA_KEY);
    const files = await buildSpriteFiles(fragment, registrations, renderStaticTile, { properties });
    const url = URL.createObjectURL(window.createStoredZip(files));
    const link = document.createElement("a");
    link.href = url;
    link.download = "maplibre-sprite.zip";
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportContainsWholeSymbolPlacement() {
    if (getDesignContext() === "sequence") return Boolean(getSequenceBaseStyle()?.svgFill.on && getSequenceBaseStyle().svgFill.noCut);
    if (getDesignContext() === "set") {
      rememberActiveStyle();
      return Object.values(FEATURE_STYLES).some((style) => style.svgFill.on && style.svgFill.noCut);
    }
    return state.svgFill.on && state.svgFill.noCut;
  }
  $("exportJsBtn").addEventListener("click", () => {
    if (exportContainsWholeSymbolPlacement()) {
      return toast("Whole-symbol SVG placement needs polygon geometry and cannot use the standard MapLibre code export");
    }
    $("ioArea").value = buildIntegrationSnippet();
    navigator.clipboard?.writeText($("ioArea").value);
    toast("Code for an existing MapLibre map copied");
  });
  $("downloadBundleBtn").addEventListener("click", async (event) => {
    if (!state.layer) return toast("Select a feature first");
    const button = event.currentTarget;
    const title = button.querySelector(".export-option-title");
    const label = title.textContent;
    button.disabled = true;
    title.textContent = "Preparing bundle";
    try {
      await downloadStaticBundle();
      toast("Static JSON + PNG bundle downloaded");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Static bundle could not be created");
    } finally {
      button.disabled = false;
      title.textContent = label;
    }
  });
  $("copyConfigBtn").addEventListener("click", () => {
    const config = getDesignContext() === "set"
      ? currentPatternSet()
      : getDesignContext() === "sequence"
        ? currentGraduatedConfig()
        : styleToCanonicalPattern("playground-pattern", "Playground pattern", currentStyle());
    $("ioArea").value = JSON.stringify(
      config,
      null,
      2,
    );
    navigator.clipboard?.writeText($("ioArea").value);
    toast(getDesignContext() === "set"
      ? "Pattern Set config copied"
      : getDesignContext() === "sequence"
        ? sequenceState.scheme === "diverging"
          ? "Diverging graduated set copied"
          : "Pattern Sequence config copied"
        : "Preset config copied");
  });
  $("downloadSpriteBtn").addEventListener("click", async (event) => {
    if (!state.layer) return toast("Select a feature first");
    const button = event.currentTarget;
    const title = button.querySelector(".export-option-title");
    const label = title.textContent;
    button.disabled = true;
    title.textContent = "Preparing sprite";
    try {
      await downloadSpriteBundle();
      toast("MapLibre sprite bundle downloaded");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Sprite could not be created");
    } finally {
      button.disabled = false;
      title.textContent = label;
    }
  });
  $("importConfigBtn").addEventListener("click", () => {
    try {
      const cfg = JSON.parse($("ioArea").value);
      if (cfg?.kind === "pattern-set") {
        loadCanonicalPatternSet(cfg);
        return toast("Pattern Set config loaded");
      }
      if (cfg?.kind === "pattern-sequence") {
        loadCanonicalPatternSequence(cfg);
        return toast("Pattern Sequence config loaded");
      }
      if (cfg?.kind === "pattern") {
        loadCanonicalPattern(cfg);
        return toast("Pattern config loaded");
      }
      loadStyle(cfg);
      applyStateToUI();
      if (state.layer) rebuildLayers();
      toast("Config loaded");
    } catch (e) { toast("Invalid JSON: " + e.message); }
  });

}
