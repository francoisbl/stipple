# Changelog

## 0.6.0 - 2026-12-30

MapLibre modernization release.

### Added

- Standard MapLibre sprite ZIP export: 1×/2× PNG atlases and JSON indexes,
  complete example style, source-neutral layers and deployment instructions.
- Disposable import workers with progress, cancellation and explicit file,
  geometry, result-size and lifetime budgets.
- Chromium/Firefox/WebKit coverage, axe and keyboard checks, and a MapLibre
  4.7.1 / 5.24.1 / 6.22.0 compatibility matrix.
- Repeatable benchmark reports, bundle/package budgets, isolated npm archive
  checks, migration/deployment guides and a runnable integration example.

### Changed

- Playground MapLibre upgraded from 6.0.0 to 6.22.0 and served locally by the
  Pages build, including the ESM shared/worker files and CSS.
- Playground split into map, import/export, state, model and UI modules.
- Regular polygon styles share one GeoJSON source and grouped layers;
  selection uses feature-state. Whole-symbol SVG placement retains point layers.
- Explicit accessible labels/states, keyboard tab/menu navigation, focus
  restoration, stronger contrast, compact reflow and reduced-motion behavior.
- Repository tooling uses Node 22 and Vitest 5.1.2. The declared library runtime
  engine remains Node >=18, and the MapLibre peer range remains >=4 <7.

### Compatibility and limits

- Public helper signatures and v1 saved/metadata formats remain unchanged.
- Runtime rendering remains RGBA/eager. Async image resolution, SDF recoloring
  and blend/global-state experiments remain internal and are not enabled in
  the public API or production editor.
- The individual PNG export remains available. Whole-symbol placement is not
  a repeating sprite. Imports keep the current workspace on error/cancellation.
- One low-severity development-only esbuild advisory remains accepted; see the
  release guide. No corrected advisory or experiment is described as a new
  production capability without a verified integration.

See [MIGRATION.md](./MIGRATION.md) and [RELEASE.md](./docs/RELEASE.md).

## 0.5.0 - 2026-10-14

- Add the optional `stippleLayout` setting with the backward-compatible
  `seeded` default and a seamless regular `staggered` layout.
- Preserve `stippleLayout` in runtime options, style metadata, parsers,
  serializers, and the v1 metadata schema.
- Add the browser-only `tileToDataUrl` helper for rendering a `TileImage` as a
  PNG or another canvas-supported data URL.

## 0.4.0

- Previous published release.
