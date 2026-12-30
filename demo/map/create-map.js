export async function createPlaygroundMap({ maplibregl, clone }) {
  // Map and optional context layers.
  // Hardtwald, just north of Karlsruhe. This is only the anchor for Sample 1;
  // subsequent samples follow the regular left-to-right grid below.
  const SAMPLE_CENTER = [8.425, 49.066];
  // OSM Liberty (OpenFreeMap, a free/no-key vector basemap) is the default
  // basemap. Its sources/layers/sprite/glyphs are merged directly into this
  // style rather than swapped in later with `setStyle`, so switching
  // basemaps stays an instant layer-visibility toggle with no flash and
  // never needs the sample polygon layers to be re-added afterwards. Its own
  // flat "background" layer is dropped since our own "bg" layer already
  // covers that. None of our own layers use text or icons, so adopting its
  // glyphs/sprite globally is safe. Falls back to no Liberty layers (the
  // "Neutral" basemap) if the fetch fails, e.g. offline.
  const neutralBasemapRequested = new URLSearchParams(location.search).get("basemap") === "neutral";
  const libertyStyle = neutralBasemapRequested
    ? null
    : await fetch("https://tiles.openfreemap.org/styles/liberty")
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  const libertyIsDefault = Boolean(libertyStyle);
  const libertyLayers = (libertyStyle?.layers ?? [])
    .filter((layer) => layer.type !== "background")
    .map((layer) => ({
      ...layer,
      // Set the correct initial visibility directly in the style instead of
      // calling map.setLayoutProperty() right after construction: the style
      // hasn't finished loading yet at that point, and MapLibre throws
      // ("Style is not done loading") for any mutation before it has,
      // aborting the rest of this script.
      layout: { ...layer.layout, visibility: libertyIsDefault ? "visible" : "none" },
    }));
  const libertyWaterLayer = libertyLayers.find((layer) => layer.id === "water");
  const libertyWaterColor = libertyWaterLayer?.paint?.["fill-color"];
  const basemapStyle = {
    version: 8,
    glyphs: libertyStyle?.glyphs ?? "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    ...(libertyStyle?.sprite ? { sprite: libertyStyle.sprite } : {}),
    sources: {
      ...(libertyStyle?.sources ?? {}),
      streets: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
      positron: {
        // CARTO's free anonymous raster endpoint now requires an API key,
        // so this uses Esri's equivalent free, no-key light basemap instead.
        type: "raster",
        tiles: ["https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        attribution: "Tiles © Esri",
      },
      bright: {
        type: "raster",
        tiles: ["https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        attribution: "Tiles © Esri",
      },
      aerial: {
        type: "raster",
        tiles: ["https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        attribution: "Tiles © Esri",
      },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": libertyIsDefault ? "#d8dfdc" : "#e9eeec" } },
      ...libertyLayers,
      { id: "basemap-streets", type: "raster", source: "streets", layout: { visibility: "none" }, paint: { "raster-saturation": -0.35, "raster-opacity": 0.82 } },
      { id: "basemap-positron", type: "raster", source: "positron", layout: { visibility: "none" } },
      { id: "basemap-bright", type: "raster", source: "bright", layout: { visibility: "none" } },
      { id: "basemap-aerial", type: "raster", source: "aerial", layout: { visibility: "none" }, paint: { "raster-saturation": -0.25, "raster-brightness-max": 0.82 } },
    ],
  };
  const map = new maplibregl.Map({
    container: "map",
    style: clone(basemapStyle),
    center: SAMPLE_CENTER, zoom: 12,
    attributionControl: false,
    respectPrefersReducedMotion: true,
  });
  map.getCanvas().setAttribute("aria-label", "Map preview");
  map.getCanvas().setAttribute("aria-describedby", "mapKeyboardHelp");
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-right");
  const attributionControl = new maplibregl.AttributionControl({ compact: true });
  map.addControl(attributionControl, "bottom-right");

  function collapseMapAttribution() {
    const attribution = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
    attribution?.classList.remove("maplibregl-compact-show");
    attribution?.removeAttribute("open");
  }

  collapseMapAttribution();
  map.once("load", collapseMapAttribution);


  return {
    map,
    SAMPLE_CENTER,
    libertyIsDefault,
    libertyLayers,
    libertyWaterColor,
    basemapStyle,
  };
}
