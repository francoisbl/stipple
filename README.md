<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/stipple-wordmark-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./assets/stipple-wordmark-light.svg"><img alt="Stipple" src="./assets/stipple-wordmark-light.svg" width="154" height="40"></picture>

**Pattern-based polygon styling for
[MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/).**

Design polygon styles visually with customizable patterns,
then export them directly to MapLibre.

<p align="center"><strong><a href="https://stipple.pages.dev/">➞ Run the playground</a></strong></p>
<a href="https://stipple.pages.dev/"><img width="1456" alt="Stipple playground showing a categorized polygon style built from distinct fill patterns" src="./assets/readme/playground-categorized.png" /></a>


## Three ways to style polygon data

| Single pattern | Categorized | Graduated |
| --- | --- | --- |
| Design and customize patterns independently. | Style each category independently with its own pattern. | Create ordered pattern sequences from numeric values. |

Choose how your data should be styled, then design the patterns: use one
pattern independently, organize patterns by category, or turn a pattern into a
visual scale.

## Design patterns visually

Build patterns from hatches, dots, grids, marks, text, or SVG symbols and adjust
their visual properties directly on the map. The same pattern engine powers
all three styling modes.

<img width="1456" alt="Stipple single-pattern designer showing an SVG palm fill with a custom background and outline" src="./assets/readme/playground-single.png" />

### Pattern types

- Line fills: horizontal, vertical, diagonal and reverse-diagonal hatches,
  crosshatch, grid, dashed hatch, zigzag, and wave.
- Mark fills: dots and dense stipple, squares, diamonds, crosses, X marks,
  triangles, and chevrons in regular, offset, or brick-like arrangements.
- Font fills: repeat a letter, an abbreviation, or a short bit of text.
- SVG fills: repeat one of the bundled symbols or bring your own SVG.
- A background colour and polygon outline to go with the pattern.

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./assets/readme/example-solid.png" alt="Polygon with a solid fill" width="100%"><br>
      <sub><em>Solid</em></sub>
    </td>
    <td align="center" width="25%">
      <img src="./assets/readme/example-stipple.png" alt="Polygon filled with a stipple pattern" width="100%"><br>
      <sub><em>Stipple</em></sub>
    </td>
    <td align="center" width="25%">
      <img src="./assets/readme/example-hatches.png" alt="Polygon filled with diagonal hatches" width="100%"><br>
      <sub><em>Hatches</em></sub>
    </td>
    <td align="center" width="25%">
      <img src="./assets/readme/example-dots.png" alt="Polygon filled with a regular dot pattern" width="100%"><br>
      <sub><em>Dots</em></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="25%">
      <img src="./assets/readme/example-grid.png" alt="Polygon filled with a grid pattern" width="100%"><br>
      <sub><em>Grid</em></sub>
    </td>
    <td align="center" width="25%">
      <img src="./assets/readme/example-font-fill.png" alt="Polygon filled with repeated text" width="100%"><br>
      <sub><em>Font fill</em></sub>
    </td>
    <td align="center" width="25%">
      <img src="./assets/readme/example-svg-symbol.png" alt="Polygon filled with a bundled SVG motif" width="100%"><br>
      <sub><em>SVG fill</em></sub>
    </td>
    <td align="center" width="25%">
      <img src="./assets/readme/example-custom-svg.png" alt="Polygon filled with a custom SVG motif" width="100%"><br>
      <sub><em>Custom</em></sub>
    </td>
  </tr>
</table>

Adjust colour, opacity, spacing, weight, angle, scale, foreground, background,
outline, and layout. Font fills also let you choose the typeface, style, and
letter spacing. SVG fills can use regular rows, offset rows, or a more
natural-looking seeded distribution.

The playground includes 34 SVG motifs covering vegetation, trees,
agriculture, water, terrain, land use, and simple shapes. The same seed always
produces the same arrangement.

## Build categorized styles

Create an independent style for each category. Every category can use its own
pattern type, colours, parameters, background, outline, placement, or SVG
symbol. Styles can remain visually balanced or be deliberately emphasized to
reflect your cartographic intent while the complete set remains visible on the
map.

## Create graduated pattern sequences

Create sequential or diverging pattern scales by varying density, weight, or
opacity across classes. Change the number of classes while preserving a
coherent low-to-high visual progression.

<img width="1456" alt="Stipple playground showing a five-class graduated dot sequence on a regional country map" src="./assets/readme/playground-graduated.png" />

`PatternSequence` and `PatternSet` describe styling, not statistical
classification or map layout. Applications bind existing numeric classes or
category values to the generated patterns; Stipple does not calculate Jenks,
quantiles, or equal intervals.

## From visual design to MapLibre

Design visually, then export the configuration you need for MapLibre GL JS:

```text
Single pattern  polygon       → custom pattern

Categorized     residential   → dots
                industrial    → hatch
                forest        → SVG

Graduated       0–20          → sparse
                20–40         → medium
                40–60         → dense
```

The copied code uses `addPatternFill`, which waits for the map style, installs
the generated textures, adapts the exported layers to an existing source, and
adds them in order:

```js
import { addPatternFill } from "stipple-maplibre";

await addPatternFill(map, {
  sourceId: "my-polygons",
  sourceLayer: null, // Use the source-layer name for vector tiles.
  pattern: exportedPattern,
});
```

The source must already exist in the map. An optional `beforeId` places the
pattern layers below an existing label or symbol layer. The returned
`layerIds` list contains every layer added to the map.

## What problem does it solve?

MapLibre provides the primitives for patterned polygon fills, but designing
and managing a complete pattern-based cartographic style still requires a lot
of manual work. Each repeated image must be created, made seamless, registered
with `addImage`, kept at an appropriate resolution, and connected to the right
style expressions and layers.

Stipple provides the visual workflow on top of those primitives. It generates
textures from compact pattern parameters, draws them in the browser, installs
them through MapLibre's public API, and keeps categorized and graduated styles
coherent as they evolve.


## But can’t I just ask AI to do this?

Fair point. But Stipple can fit into that workflow.

Whether you build maps by writing code yourself or with the help of AI,
the playground gives you direct visual control over the result.
Instead of refining a pattern through a back-and-forth series of prompts
and corrections, you can adjust it interactively until it looks exactly
the way you want.

Once you're happy with the result, export the corresponding MapLibre code
or Stipple configuration and use it directly in your project, or feed it
back into your AI-assisted workflow.

## Run the playground

[Open the Stipple playground](https://stipple.pages.dev/). No installation or
coding is required. Start with the included sample polygons or import your own
data, customize the fills visually, and export the result. Files are processed
locally in the browser and are not uploaded to a server.

The built-in previews match the design task: Single pattern uses one neutral
polygon, Graduated uses a regional country map, and Categorized uses complete
contiguous administrative coverage for close pattern comparison. These are
preview geometries only; imported features remain ordinary user data.

The compact transfer icon beside the active map-legend swatch copies the
complete selected style, including its pattern, background, outline, placement,
and scale, between Single pattern and individual Categorized entries without
changing geometry or category keys.

### Run it locally

From a clone of this repository, install the development dependencies and
build Stipple:

```sh
npm install
npm run build
```

The repository itself is the `stipple-maplibre` package, so you do not need to
install it separately. Serve the repository over HTTP and open
[`demo/index.html`](./demo/index.html); module imports and workers require an
HTTP origin. `node scripts/serve-e2e.mjs` serves it at
`http://127.0.0.1:4173/demo/` after building.

## Supported file formats

The basic input is GeoJSON. The playground also understands GeoPackage,
GeoParquet, Shapefile (loose or zipped), FlatGeobuf, KML, GPX, GML, DXF, and
other common vector formats.

Polygon and MultiPolygon features are supported. If a file contains several
polygon parts, each one can have its own style. Non-polygon features are
ignored.

Imports run in a dedicated worker with stage updates and a Cancel import
button. The existing map is preserved on cancellation or failure. Format
readers are downloaded only when needed; file contents stay in the browser.

Limits are 200 MB of selected files, 10,000 polygon parts to validate and the
first 64 parts to edit. Additional geometry, output-size and timeout limits
are documented in [`demo/IMPORT_WORKERS.md`](./demo/IMPORT_WORKERS.md).
GDAL and Shapefile readers reproject known CRS to WGS84; GeoParquet must
already use WGS84/CRS84.

## Installation

Install [`stipple-maplibre`](https://www.npmjs.com/package/stipple-maplibre)
alongside MapLibre GL JS:

```sh
npm install stipple-maplibre maplibre-gl
```

`maplibre-gl` is a peer dependency. Stipple currently supports MapLibre GL JS
versions 4, 5, and 6.

## Basic usage

This example adds a 45-degree hatch texture to an existing GeoJSON source
called `my-polygons`:

```js
import maplibregl from "maplibre-gl";
import { syncPatternTexture } from "stipple-maplibre";

const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty",
});

map.on("load", () => {
  syncPatternTexture(map, {
    imageId: "my-hatches",
    pattern: "hachures",
    size: 33,
    color: "#2c6a5b",
    weight: 2,
    angle: 45,
  });

  map.addLayer({
    id: "my-pattern-layer",
    type: "fill",
    source: "my-polygons",
    paint: {
      "fill-pattern": "my-hatches",
      "fill-opacity": 1,
    },
  });
});
```

The generated texture is registered as `my-hatches`, and that same name is
used in the layer's `fill-pattern` property.

## Stipple layouts

Stipple supports two deterministic dot layouts. The default, `seeded`, spreads
dots irregularly for a natural-looking texture and preserves the rendering of
earlier releases. Choose `staggered` for a regular offset grid, commonly used
for regulatory zones and other conventional cartographic symbology:

```js
syncPatternTexture(map, {
  imageId: "ecological-link",
  pattern: "stipple",
  size: 16,
  color: "#315f2f",
  weight: 2,
  angle: 0,
  stippleLayout: "staggered",
});
```

Omitting `stippleLayout` is equivalent to `stippleLayout: "seeded"`.
`stippleCount` controls only the seeded layout; the staggered layout derives
its regular cell count from the tile size.

To reuse the exact rendered tile in a browser legend, convert it directly to a
data URL:

```js
import { makeTile, tileToDataUrl } from "stipple-maplibre";

const tile = makeTile("stipple", 16, "#315f2f", 2, 0, {
  pixelRatio: window.devicePixelRatio,
  stippleLayout: "staggered",
});
const legendDataUrl = tileToDataUrl(tile); // PNG by default
```

`tileToDataUrl` uses the browser canvas API and throws a clear error when it is
called in an environment without a browser canvas.

## SVG patterns

Pass Stipple an SVG string and choose how the symbols should be spread out:

```js
import { installSvgPatternFill } from "stipple-maplibre";

await installSvgPatternFill(map, {
  imageId: "grass-pattern",
  svg: grassSvgMarkup,
  seed: "parcel-42",
  distribution: "natural",
  minSpacing: 4,
});
```

You can then use `grass-pattern` as the layer's `fill-pattern`. The playground
also accepts pasted SVG markup or an uploaded `.svg` file.

## Font patterns

Font fills are rasterized after the requested web font is ready:

```js
import { installFontPatternFill } from "stipple-maplibre";

await installFontPatternFill(map, {
  imageId: "vineyard-letters",
  text: "V",
  fontFamily: "'Source Serif 4', serif",
  fontSize: 20,
  fontStyle: "italic",
  horizontalSpacing: 26,
  verticalSpacing: 22,
  rotationDeg: -20,
  stagger: true,
  color: "#315f2f",
});
```

Use `vineyard-letters` as the layer's `fill-pattern` in the same way.

## Export and runtime integration

The playground can export:

- ready-to-use MapLibre code;
- a reusable Stipple configuration;
- a static bundle containing style layers, generated pattern images, and an
  integration helper;
- a standard MapLibre sprite bundle with 1×/2× PNG atlases, JSON indexes and
  a complete example style that MapLibre loads directly.

For the sprite export, choose **Download MapLibre sprite**, host the extracted
folder over HTTP(S), then set the root `sprite` field in `style.json` to your
absolute hosting URL without an extension (for example,
`https://your-host.example/maps/sprite`). Pass the URL of `style.json` to the
MapLibre map's `style` option. MapLibre chooses the appropriate atlas density
automatically; this path requires no Stipple runtime or image installation code.
The example uses synthetic rectangles. Adapt `layers.json` to your own source
to reuse the motifs on your data. See [the sprite export guide](./demo/SPRITE_EXPORT.md)
for the file layout, size limits and source properties.

For lower-level, code-driven styles, `buildStyleFragment` creates the
background, pattern, and outline layers together. The resulting style metadata
carries the pattern recipe. `installPatternFills` reads those recipes and
installs every texture the map needs:

```js
import { installPatternFills } from "stipple-maplibre";

map.on("load", async () => {
  await installPatternFills(map, map.getStyle());
});
```

If your application replaces styles while it is running, use one observer to
keep the patterns installed:

```js
import { observePatternFills } from "stipple-maplibre";

const patterns = observePatternFills(map);
map.on("load", () => patterns.refresh());

// When the map or component is removed:
patterns.dispose();
```

## Are exported styles normal MapLibre JSON?

The runtime integration exports normal MapLibre layers with recipes in
versioned metadata. `installPatternFills` recreates and installs the textures
when the style loads. A JSON layer fragment alone does not include its images.

MapLibre, Maputnik, and MapLibre Native do not interpret the
`maplibre-pattern-fills:v1` metadata on their own. Call `installPatternFills`,
or use the standard sprite export to reference prerendered images directly in
a complete style. The individual PNG bundle with its integration helper is
also available.

The metadata format is documented in
[`schema/pattern-metadata-v1.schema.json`](./schema/pattern-metadata-v1.schema.json).

## Rendering details

### Zoom behaviour

Two scaling modes are available:

- **Screen scale** keeps the pattern the same visual size on screen.
- **Ground scale** makes it behave like something printed on the map itself.

Ground-scaled patterns use several texture sizes and let MapLibre blend
between them. That avoids the sudden jump you normally get at integer zoom
levels. Stipple patterns also keep the same deterministic layout while they
scale, so dots and symbols do not reshuffle on every zoom.

By default, textures follow the display pixel ratio, capped at 2x. You can
also force a softer 1x texture when that suits the map better.

### Symbols at polygon edges

A repeating `fill-pattern` is always clipped at the polygon boundary. That is
how MapLibre works.

Stipple also includes an experimental `installSvgIconScatter` API. Instead of
drawing one repeating texture, it places individual symbols only where the
whole icon fits inside the polygon. It is useful when clipped trees, houses,
or other recognizable symbols would look wrong. This API may still change
before version 1.0.

## Security and browser support

If you let people provide their own SVG, treat that markup as untrusted input.
Apply the same validation and Content Security Policy rules you use elsewhere
in your application.

SVG rasterization uses a temporary `blob:` image URL, so a restrictive CSP
must allow `blob:` in `img-src`.

The package targets modern evergreen browsers and Node.js 18 or newer. SVG
and font rasterization need a browser; the geometric pattern engine also runs
in Node. CI verifies the public MapLibre integration against the pinned
compatibility targets for majors 4, 5, and 6: 4.7.1,
5.24.1, and 6.22.0.

Repository development uses Node.js 22. Install the Playwright browsers once,
then run the browser suite with:

```bash
npx playwright install chromium firefox webkit
npm run test:e2e
```

The suite exercises the playground on all three engines, captures console and
page errors, and keeps one canonical Chromium screenshot for the style editor.
The GitHub Actions compatibility matrix temporarily installs each supported
MapLibre major without adding the older versions to the package lock.

The playground also has axe and keyboard checks on all three engines, covering
editor tabs, selection, popovers, imports and exports. It supports compact
layouts and reduced motion. See the [accessibility guide and manual keyboard
recipe](./demo/ACCESSIBILITY.md) for verification scope and shortcuts.

For the 0.6.0 modernization release, see the [migration guide](./MIGRATION.md),
[deployment/CSP guide](./demo/DEPLOYMENT.md), [runnable examples](./examples/README.md),
[repeatable benchmarks and budgets](./benchmarks/README.md), and
[release verification procedure](./docs/RELEASE.md).

```sh
npm run benchmark -- --samples=3
npm run test:package -- --browser
```

These commands produce local measurement reports and an installed-archive
smoke check. The [release procedure](./docs/RELEASE.md) describes the versioned
archive, publication rehearsal and manual npm publishing workflow.

## Repository structure

- `src/engine` draws patterns, scatters points, and calculates zoom scaling.
  It has no MapLibre dependency.
- `src/maplibre` connects those pieces to MapLibre GL JS.
- `demo/` contains the playground, its motif catalogue, and its interface.
- `schema/` contains the exported metadata schema.

## Project status

This repository targets version `0.6.0`. Published versions are listed on
[npm](https://www.npmjs.com/package/stipple-maplibre). The whole-symbol
scatter API is the only part currently marked experimental.

## Licence

MIT. See [LICENSE](./LICENSE).
