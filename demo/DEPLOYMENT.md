# Deployment, workers and Content Security Policy

## Build and serve

```sh
npm ci
npm run build:pages
node scripts/serve-e2e.mjs
```

For local review, open `http://127.0.0.1:4173/_site/?basemap=neutral`.
Deploy the complete `_site/` directory to a static HTTP(S) host. The server
script is a local review/test server bound to loopback, not a production host.
`file://` cannot run this native module/worker workflow reliably.

The build copies MapLibre 6.22.0's ESM main, shared and worker modules and CSS
to `vendor/maplibre-gl/`, and both Stipple bundles to `dist/`. It preserves
the directory layout for editor modules, motifs and geography. Serve `.js`
and `.mjs` as JavaScript, `.wasm` as `application/wasm`, and JSON/GeoJSON with
their corresponding MIME types. Keep old fingerprinted assets available or
invalidate HTML and modules together when deploying an update.

## Worker ownership and external resources

| Resource | Location / behavior |
| --- | --- |
| MapLibre worker | Same-origin `vendor/maplibre-gl/maplibre-gl-worker.mjs`; shared module beside it |
| Import worker | Same-origin `io/vector-worker.js`, classic worker with dynamic ESM imports |
| Geometric patterns / GeoJSON | Local code; no external format reader |
| Shapefile | jsDelivr, pinned shpjs 6.2.0 |
| GeoParquet | jsDelivr, pinned hyparquet 1.27.1 and compressors 1.1.1 |
| GDAL formats | jsDelivr, pinned gdal3.js 2.8.1 JS/WASM/data files |
| Editor fonts | Google Fonts stylesheet and font servers |
| Basemaps | OpenFreeMap style resources and the selected raster endpoints |
| SVG/text rasterization | Temporary `blob:` image URLs and browser canvas |

Every vector import creates a disposable worker. It receives File/Blob handles,
loads only the required reader and validates/reprojects data. Success commits
one bounded result; cancel, timeout, crash or replacement terminates the worker.
The selected files are processed locally. Reader/font/basemap requests download
resources; this application does not send the selected file contents to them.

The Pages build rewrites the worker's library import to `_site/dist/index.js`.
Do not rename/move the worker independently of its sibling modules. Native
reader initialization can allocate memory before geometry checks run; the
budgets below are not a hard cap on WASM, browser, native or GPU memory.

## A tested CSP profile

Generate a header from the actual built HTML:

```sh
node scripts/csp-profile.mjs
node scripts/csp-profile.mjs --import-worker
```

Install the first `Content-Security-Policy` header on the document and MapLibre
worker, and the second on `io/vector-worker.js`. Firefox also checks nested
reader module imports against `worker-src`: its import-worker profile permits
the reader CDN there, while the document retains `worker-src 'self'`.
The script hashes the inline module bootstrap; regenerate it after
HTML/build changes. It permits self-hosted scripts/workers, the pinned reader
CDN, reader WebAssembly compilation, Google Fonts and local/data/blob images.
JavaScript `unsafe-inline` and `unsafe-eval` are not granted. Styles currently
need `unsafe-inline` for existing style attributes and MapLibre's dynamic DOM.
The profile source is [scripts/csp-profile.mjs](../scripts/csp-profile.mjs).

This profile targets **`?basemap=neutral`**. For other basemaps, extend the
connection/image allowlist to cover the selected style's sources, sprite and
glyph URLs, including OpenFreeMap and/or the raster hosts in `map/create-map.js`.
Inspect the actual style's transitive URLs rather than assuming one tile host
covers every resource. Without those additions the neutral profile intentionally
blocks external basemap downloads. For a fully local installation, host the
readers/fonts yourself and update their pinned URLs/imports before tightening
the policy to your origins.

The current same-origin MapLibre 6 ESM worker needs `worker-src 'self'`.
Cross-origin SDK loading, older UMD distributions and opaque origins can have
different worker requirements. When integrating into another app, use its
MapLibre version's [CSP guidance](https://maplibre.org/maplibre-gl-js/docs/#csp-directives)
and configure a same-origin worker URL if appropriate. This guide describes
the pinned 6.22.0 deployment, not every future SDK or host configuration.

The profile does not enable cross-origin isolation or Trusted Types enforcement;
neither is required by this workflow. Applications adopting those policies must
verify their own third-party resources and SDK integration.

## Limits and failure behavior

| Import resource | Limit |
| --- | ---: |
| Selected files combined | 200 MiB, at most 64 distinct basenames |
| Converted GeoJSON output | 256 MiB |
| Validated polygon parts | 10,000 |
| Decoded / retained coordinate positions | 1,000,000 / 200,000 |
| Editable parts | 64 |
| Serialized worker result | 8 MiB |
| GeoParquet rows before decompression | 100,000 |
| Traversal depth / visited nodes | 64 / 2,000,000 |
| Import worker lifetime | 180 seconds |

Limits live in `io/import-limits.js` and `io/vector-readers.js`. Projected
GeoParquet is rejected; supported projected Shapefile/GDAL inputs are reprojected.
Data that fail validation or exceed limits leave the current workspace intact.
See [IMPORT_WORKERS.md](./IMPORT_WORKERS.md) for the protocol and reader tests.

Sprite export permits up to 1,024 registered images, with atlases bounded to
2048² pixels at 1× and 4096² at 2×. Individual PNG ZIP export remains available
for larger catalogs. Whole-symbol SVG placement requires geometry and cannot
be represented as a repeating sprite. See [SPRITE_EXPORT.md](./SPRITE_EXPORT.md).

## Verification

```sh
npx playwright test test/e2e/deployment.spec.ts
E2E_EXTERNAL_READERS=1 npx playwright test test/e2e/deployment.spec.ts
```

Tests apply the generated policy to document and worker responses. They execute
the runnable integration example, local MapLibre, SVG rasterization, GeoJSON
import and sprite download, and optionally the four real external readers.
They assert no document policy violations or uncaught page errors. Native
reader conversions must complete under the worker's policy as well.
