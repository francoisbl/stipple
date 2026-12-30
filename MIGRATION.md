# Migration from 0.5.0 to 0.6.0

This guide covers the MapLibre modernization changes in 0.6.0. Saved styling
formats and public helper signatures remain compatible with 0.5.0.

## Library consumers

The public import path, existing helpers, v1 metadata and canonical model
formats are unchanged. Keep your MapLibre integration and saved Pattern,
PatternSet or PatternSequence objects. The peer range remains `>=4 <7`; the
tested matrix is 4.7.1, 5.24.1 and 6.22.0. Runtime installation remains eager
RGBA, including on MapLibre 6.

```js
import { patternFromLegacyDefinition, createPatternStyleFragment, addPatternFill } from "stipple-maplibre";

const pattern = patternFromLegacyDefinition({
  kind: "geometric", pattern: "hachures", size: 24,
  color: "#1f4e79", weight: 2, angle: 45,
}, { id: "forest" });

// After the polygon source exists:
await addPatternFill(map, {
  sourceId: "polygons",
  sourceLayer: null,
  pattern: createPatternStyleFragment(pattern),
});
```

The runnable [runtime example](./examples/README.md) uses this path. Existing
legacy `maplibre-pattern-fills:v1` recipes are still supported. Converting a
legacy definition to a canonical Pattern is optional, not a required migration.
The library still has no runtime npm dependencies; MapLibre is supplied by the
host app. Geometric rendering works in Node; SVG/text need a browser canvas.

Type verification uses `module: ESNext`, `moduleResolution: Bundler`, strict
checking and `skipLibCheck: false`. A separate strict `NodeNext` check exposed
extensionless imports in MapLibre 5.24.1's transitive `@maplibre/geojson-vt`
declarations (TS2834). The modernization does not patch those upstream types.
Consumers using NodeNext must assess that SDK/compiler combination separately;
passing browser runtime tests does not establish support for every TS profile.

## Deploying or modifying the playground

Use Node 22 for repository tooling, `npm ci`, then `npm run build:pages`.
Deploy the entire `_site/` directory, including `dist/`, `vendor/`, `io/`,
`map/`, `model/`, `state/`, `ui/`, motifs and data. A copy of `index.html` alone
is insufficient. Development and deployment require HTTP(S), not `file://`.

The editor uses MapLibre 6.22.0 with its ESM main/shared/worker files and local
CSS. Old integrations that directly loaded `maplibre-gl.js` should follow
MapLibre's [v5 to v6 migration guide](https://maplibre.org/maplibre-gl-js/docs/guides/v5-to-v6-migration-guide/)
when moving their own SDK to 6. The package's MapLibre 4/5 support is unchanged.

`demo/app.js` now coordinates native ES modules. Custom forks should adapt
behavior through the extracted controllers instead of copying a historical
monolithic script. The internal map uses one shared polygon source and grouped
layers, with feature-state for selection. Internal source/layer IDs and the
runtime feature ID property are implementation details; integrate exported
styles or the public API rather than querying old `feature_*` map IDs.

## Imports and CSP

Imports now use a disposable worker, with progress and Cancel import. The
current map changes only after success. Geometries, projection validation and
reader downloads happen in the worker. Large or overly complex inputs can now
be rejected explicitly; the editor retains at most 64 polygon parts.
See [worker limits](./demo/IMPORT_WORKERS.md) and [deployment/CSP](./demo/DEPLOYMENT.md).
Selected files are processed locally; downloading a reader does not upload
the selected data to its CDN.

## Exports

Existing code/configuration and individual PNG ZIP exports remain available.
The additional **Download MapLibre sprite** option generates standard PNG/JSON
atlases at 1×/2× plus a complete example style. Host the folder and replace the
example's absolute sprite URL. The example uses synthetic rectangles, not
imported user geometry. Preserve `category` or numeric `step` properties when
adapting layers to your own data. See [SPRITE_EXPORT.md](./demo/SPRITE_EXPORT.md).

Whole-symbol SVG placement requires geometry and cannot be exported as a
repeating sprite or individual repeating PNG. Solid fills need no textures.
The sprite export has an atlas budget; use the individual PNG export for
designs that exceed it.

## Keyboard workflows and experiments

The editor now exposes selected/pressed states, associated field labels and
text/SVG tab panels. Arrow keys navigate choices, and Escape returns focus
from popovers. Rebuilt choices preserve focus. Review custom automation that
relied on visual classes alone; prefer accessible names/states. Shortcuts and
manual checks are in [ACCESSIBILITY.md](./demo/ACCESSIBILITY.md).

Async image resolution, SDF recoloring and layer composition remain isolated
experiments. They are not npm exports or production editor defaults. In
particular, MapLibre cannot mix SDF/RGBA patterns in one fill layer; enabling
SDF in a custom fork requires separate groups and a fidelity review. Measured
results and limits are in [MODERN_MAPLIBRE.md](./demo/MODERN_MAPLIBRE.md).
