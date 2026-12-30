# Integration examples

```sh
npm ci
npm run build
node scripts/serve-e2e.mjs
```

Open [the runtime example](http://127.0.0.1:4173/examples/runtime.html).
It loads the locally installed MapLibre 6 ESM SDK and built library, adds an
original rectangle and installs a canonical pattern. It fetches no basemap,
font, SVG or geographic dataset. In a bundled app, replace the relative
imports with `maplibre-gl` and `stipple-maplibre`.

For a complete style with standard sprites, build the playground with
`npm run build:pages`, open `http://127.0.0.1:4173/_site/?basemap=neutral`,
then choose **Download MapLibre sprite**. The ZIP itself contains `style.json`
and a deployment README. Host it and update its absolute sprite URL; pass the
hosted style URL to a normal MapLibre map. No Stipple installer is needed.
See [the sprite guide](../demo/SPRITE_EXPORT.md).

The package smoke check installs the actual `.tgz`, exercises the Node ESM and
IIFE bundles, type-checks a consumer and can install a real pattern in Chromium:

```sh
npm run test:package -- --browser
```

Deployment tests also execute this runtime example with a CSP header.
