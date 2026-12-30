# Standard MapLibre sprite export

Choose **Export → Download MapLibre sprite**. The ZIP contains a
`maplibre-sprite/` directory:

| File | Purpose |
| --- | --- |
| `sprite.png`, `sprite.json` | Atlas and index at display density 1× |
| `sprite@2x.png`, `sprite@2x.json` | Atlas and index at display density 2× |
| `style.json` | Complete version-8 style with synthetic rectangle examples |
| `layers.json` | Original source-neutral layers without runtime metadata |
| `README.md` | Deployment and integration instructions |

The format follows the [MapLibre sprite specification](https://maplibre.org/maplibre-style-spec/sprite/).
Each index entry has physical-pixel `x`, `y`, `width`, `height`, `pixelRatio`
and `sdf: false`. Text and SVG are rasterized while exporting; no fonts,
external SVGs, image installer or Stipple runtime are needed when displaying it.

## Use the complete style

1. Extract and host the whole directory over HTTP(S).
2. Replace `https://example.com/maplibre-sprite/sprite` in `style.json` with
   the **absolute** URL of your hosted sprite, without a file extension.
3. Use your hosted `style.json` URL in the normal MapLibre `style` option:

```js
const map = new maplibregl.Map({
  container: "map",
  style: "https://your-host.example/maps/style.json",
});
```

For that example, the root field in the hosted style is:

```json
"sprite": "https://your-host.example/maps/sprite"
```

MapLibre requests the `.png` and `.json` files itself, including `@2x` on
high-density displays. The exporter cannot know the eventual deployment URL;
the placeholder must be replaced before use. Serve the assets from the same
origin as your app or configure CORS on the hosting server.

`style.json` contains synthetic rectangles, centered and framed according to
their count. Imported geometries are never included in this example. The
example properties reproduce the categorical `category` keys or zero-based
graduated `step` values used by the exported expressions, including numeric
diverging keys.

## Use your own data or an existing style

Keep the sprite files together and set the root `sprite` URL on your complete
style. Add your polygon source, then copy `layers.json` layers, replacing
`<source>` in their IDs and source fields. For GeoJSON, remove `source-layer`;
for vector tiles, set the actual source-layer name. Preserve the image IDs and
zoom expressions in `fill-pattern`.

Categorized data must provide matching `category` values with the same type
(string or number). Graduated data must provide zero-based numeric `step`
values. All registered ground-scale variants are included. When a style
already has a sprite, merge the assets/indexes with your build tooling or
use the individual PNG export and its installer. Replacing a style's sprite
URL also replaces its existing icon catalog.

## Density, packing and limits

Both densities render from the same recipes. The 2× atlas doubles coordinates,
dimensions and periodic gutters, so image IDs and logical sizes stay identical.
Fractional recipe sizes can round differently at each density; only those
tiles are resampled periodically with premultiplied-alpha interpolation to
restore an exact 1:2 pair. The index excludes all gutters.

Packing is deterministic, uses power-of-two atlas dimensions, allows up to
1,024 image IDs and is bounded to 2048×2048 pixels at 1× and 4096×4096 at 2×.
The 2× images render one at a time after the 1× layout is known. Designs that
exceed the budget fail with an actionable message; reduce the number or size
of motifs or use **Download JSON + PNG**, which remains available separately.
Solid fills need no textures and produce empty indexes with transparent PNGs.
Whole-symbol placement requires live geometry and is rejected as a repeating
sprite, just as it is for the individual PNG export.

## Verification

```sh
npx vitest run test/demo/spriteAtlas.test.js test/demo/spriteExport.test.js
npx playwright test test/e2e/sprite-export.spec.ts
```

Unit tests check packing, pixel preservation, edge/corner gutters, input
budgets, recipe conflicts, density normalization and complete-style validity.
Browser tests download the actual ZIP and serve its files to a separate page
that imports only MapLibre. They check automatic 1×/2× selection, visible
rendering, ground-scale variants, mixed categorized styles, sequential and
diverging classes, solid fills and whole-symbol rejection on Chromium,
Firefox and WebKit. CI also runs these exports against the supported MapLibre
4/5/6 versions on Chromium.
