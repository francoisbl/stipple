# Vector import workers

Every import creates one disposable classic worker. Files are passed as
structured-cloned Blob handles rather than array buffers read on the UI thread.
The worker loads only the required reader, reads and converts the files,
validates their geometry and returns at most 64 editable polygon parts.

The controller applies the result once, after success. Progress messages are
stage descriptions, with an indeterminate progress bar; they are not invented
percentages. Cancel import terminates the worker immediately, including during
synchronous parsing or native GDAL conversion. A replacement import, timeout,
crash, message-clone failure or page exit also releases the worker. Late results
from an earlier request cannot overwrite a newer import.

## Readers and build

- GeoJSON uses JSON parsing and the library's `importGeoJsonPolygons` inside
  the worker. No external reader is downloaded.
- Shapefile uses the existing pinned shpjs 6.2.0 ES module. Projection and
  encoding companions remain text, while geometry/DBF remain binary.
- GeoParquet uses hyparquet 1.27.1 and hyparquet-compressors 1.1.1, with a row
  budget checked from metadata before decoding. Projected CRS are rejected.
- GeoPackage and other vector formats use GDAL 2.8.1. Its classic script is
  loaded with importScripts, then its automatic RPC handler is replaced by the
  import protocol's handler. GDAL runs directly in this worker (`useWorker:
  false` here does not mean running on the UI thread). WORKERFS mounts the File
  array, avoiding the UI's former DataTransfer/FileList conversion and copies
  into a main-thread WASM filesystem. Every opened dataset is closed in finally.

Workers are discarded after each import, releasing native/WASM state instead
of retaining an idle GDAL runtime. This trades reinitialization for predictable
cancellation and cleanup. External readers require a network connection on
first use; failed downloads leave the current workspace intact.

The Pages build copies the ESM library to `_site/dist/index.js` and rewrites
the worker's library URL. Direct development uses the repository's `dist/`.
Serve over HTTP; file:// origins do not support this module/worker workflow.
Deployment CSP must permit same-origin workers, the existing CDN readers and
their WASM/data downloads. No files are uploaded to those CDNs.

## Budgets

| Resource | Limit |
| --- | ---: |
| Selected files, combined | 200 MiB |
| Companion files per import | 64, distinct basenames |
| GDAL-converted GeoJSON, combined | 256 MiB |
| Validated polygon parts | 10,000 |
| Coordinate positions in decoded data | 1,000,000 |
| Coordinate positions in retained parts | 200,000 |
| Editable result serialized as UTF-8 JSON | 8 MiB |
| GeoParquet rows before decompression | 100,000 |
| Traversal depth / visited nodes | 64 / 2,000,000 |
| Worker lifetime | 3 minutes |

Budgets are centralized in `io/import-limits.js`. Complexity checks bound the
recursive library validation and the result sent back to the UI. The native
reader can allocate memory while decompressing, before output checks run;
these limits are not a hard cap on WASM, browser or GPU memory. A native crash
is reported as a worker failure without committing partially imported data.

## Tests

`npm run validate` covers limits, omission counts, projection handling,
GeoParquet metadata, GDAL cleanup and worker lifecycle. Browser tests exercise
a CPU-bound decoder in the real worker, keep map controls usable, cancel it,
then import again; they also test a worker crash and malformed input.

The regular suite keeps these checks independent of reader CDNs. To exercise
real KML, GeoPackage, Shapefile and compressed GeoParquet on all three engines:

```bash
E2E_EXTERNAL_READERS=1 npx playwright test test/e2e/import-workers.spec.ts
```

The dedicated `vector-import-readers` CI job runs those real-reader checks on
Chromium. Fixtures are small original polygons; their provenance is in
`test/e2e/fixtures/README.md`.
