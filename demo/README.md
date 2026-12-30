# Playground architecture

`app.js` connects the editor state, thematic examples and DOM controls. The
browser entry remains `index.html`; native ES modules are copied unchanged by
`npm run build:pages`.

## Modules

- `map/create-map.js` constructs the base style and MapLibre instance.
- `map/pattern-renderer.js` manages textures, zoom variants, polygon layers
  and repainting. It receives the map and callbacks rather than reading DOM controls.
- `map/shared-polygons.js` owns one polygon source, compiles per-feature styles
  into shared layers and uses feature-state for selection. Geometry changes are
  batched once per microtask. Style changes do not resend geometry.
- `model/style-adapter.js` converts editor styles to canonical Pattern objects
  and back. It has no DOM or MapLibre instance dependency.
- `io/vector-import.js` connects the file picker, drop zone and progress UI
  to the editor callback. `io/import-client.js` owns worker cancellation and
  timeout; `io/vector-worker.js` and `io/vector-readers.js` load format readers,
  decode, reproject and validate data away from the UI thread.
- `io/export-controller.js` handles configuration, integration code and ZIP/PNG
  downloads. It obtains the active context through getters at action time.
- `io/sprite-export.js` collects image recipes, renders 1×/2× bundles and builds
  a complete example style. `io/sprite-atlas.js` packs deterministic bounded
  atlases with periodic gutters. `io/png.js` encodes browser RGBA tiles.
- `state/history.js` owns the undo/redo stack, debounce and session storage.
  The coordinator supplies snapshot capture and restoration callbacks.
- `ui/panel-resizer.js` owns panel sizing, pointer and keyboard controls and
  the persisted panel width.
- `ui/accessibility.js` owns choice/tab keyboard navigation, accessible button
  state, popover focus behavior and focus preservation for rebuilt choices.

Factories receive stable objects and callbacks explicitly. Values that change
identity, such as the active design context or the sequence base style, are
read through getters to avoid stale state. The renderer and style adapter use
a deferred callback for preset conversion because they collaborate during rendering.

The remaining editor and thematic orchestration stays in `app.js`; smaller
controllers can be extracted there as those workflows evolve. The worker
protocol and import limits are documented in [IMPORT_WORKERS.md](./IMPORT_WORKERS.md).

## Verification

Run `npm run validate` for unit tests, TypeScript and library builds. Run
`npm run test:e2e` for the deployed playground on Chromium, Firefox and WebKit.
The latter checks GeoJSON import, editing, code and ZIP export, session
restoration and the canonical Chromium visual baseline.
Sprite tests also download the ZIP, check density metadata and load its style
in a separate MapLibre-only page at both display densities. The format and
deployment instructions are in [SPRITE_EXPORT.md](./SPRITE_EXPORT.md).
The suite also runs axe and keyboard/reflow/motion checks. Semantics, scope and
the manual keyboard recipe are in [ACCESSIBILITY.md](./ACCESSIBILITY.md).
Deployment headers, worker resources and limits are in
[DEPLOYMENT.md](./DEPLOYMENT.md). Repeated benchmark reports and enforced byte/
structure budgets are in [benchmarks/README.md](../benchmarks/README.md).

## Modern MapLibre experiments

`experiments/modern-maplibre.js` contains internal prototypes for async image
resolution, SDF recoloring and layer composition. They are exercised by the
browser matrix and are not enabled in the production renderer or npm exports.
Measurements, fallbacks and integration decisions are in
[MODERN_MAPLIBRE.md](./MODERN_MAPLIBRE.md).

## Polygon rendering budget

Regular clipped polygon patterns share background, pattern, solid-fill and
outline layers, plus three selection/idle layers. Line styles with different
dash arrays use separate outline groups; the count depends on distinct dash
styles rather than polygon count. Zoom stop grids are merged at the top level
of the pattern expression to preserve MapLibre's zoom evaluation/cross-fading.

Whole-symbol SVG placement keeps its dedicated point sources and symbol layers.
These are not polygon geometry and are excluded from the one-polygon-source
budget. Runtime feature IDs are added only to the map copy; imported properties,
session snapshots and exports keep their original values.

The structural performance test imports 64 polygons, verifies one GeoJSON
source and at most seven layers for the default style, then exercises independent
fills, zoom variants, dashed outlines, map picking and context restoration.
See [POLYGON_PERFORMANCE.md](./POLYGON_PERFORMANCE.md) for measurements and reproduction.
