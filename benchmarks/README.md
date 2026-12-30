# Reproducible measurements and budgets

## Run

```sh
npm ci
npx playwright install chromium
npm run benchmark -- --samples=3
```

The command builds the Pages deployment through Playwright, runs one worker
with no test retries, repeats six scenarios and writes
`artifacts/benchmarks/current.json`, its raw Playwright JSON and log. It fails
if a scenario/assertion fails, an attachment is missing, a bundle exceeds its
byte budget or the current default polygon source/layer budget is exceeded.
Choose 1–10 samples and another destination with `--samples=N --output=path`.

The polygon fixture imports 64 original five-vertex rectangles on an 8×8 grid.
The basemap is neutral and Google Fonts are stubbed. Other scenarios measure
the isolated image catalog, SDF/RGBA recoloring and composition experiments;
they do not enable them in production. Their measurements and pixel assertions
use the same local MapLibre build and no external map resources.

For the historical architecture, using today's SDK and current test harness:

```sh
E2E_POLYGON_BASELINE_REF=71e0789bb379a7bb6c2be7b2fc56fde509641e8e npm run benchmark -- --samples=3 --output=artifacts/benchmarks/baseline.json
```

The historical `app.js` is read from Git and substituted only in the browser's
test route. Working files are not changed. The other five scenarios still use
today's experiments; only the polygon architecture differs in this comparison.

## Recorded local sample

The checked-in [current](./results/current.json) and
[historical](./results/baseline.json) reports contain raw samples, min/median/max,
SDK/browser/Node versions, hardware and viewport metadata. They were recorded
from an uncommitted modernization worktree based on `71e0789`; `dirty: true`
is intentional and must not be interpreted as a benchmark of that clean commit.
The development package metadata was still 0.5.0. No registry release is implied.

Machine: Apple M4 Pro, 24 GiB RAM, macOS/Darwin arm64, Node 22.22.2,
Chromium 160.0.8195.19, MapLibre 6.22.0. Three repetitions each:

| Polygon metric | Historical median (min–max) | Shared median (min–max) |
| --- | ---: | ---: |
| GeoJSON sources | 64 | 1 |
| Polygon layers | 384 | 6 |
| Import to map idle | 1,063 ms (1,061–1,122) | 482 ms (461–792) |
| Incremental main-thread JS heap after GC | 5,430,896 bytes (5,189,308–5,456,084) | 1,153,188 bytes (626,208–1,532,772) |
| Mean repaint frame interval | 48.30 ms (46.01–48.81) | 15.92 ms (15.64–16.04) |

Timing includes file upload, editor updates, camera settling and waiting for
MapLibre idle. Heap is Chromium CDP main-thread JS heap after explicit GC;
it excludes worker heaps, WASM/native allocations and GPU memory. Frame timing
uses 30 `requestAnimationFrame` samples while repainting a stationary map. It
is not an interactive pan/zoom stress test. Tests use reduced motion. These
small local samples are diagnostics, not statistical guarantees or cross-machine
performance claims. Shared rendering and import workers both changed, so the
memory difference must not be attributed solely to grouping layers.

In the current experiment samples, the initial visible catalog generates
1 rather than 64 textures (65,536 rather than 4,194,304 RGBA bytes). Initial
image plus 60 recolorings generate 1 SDF texture rather than 61 RGBA textures
(16,384 rather than 999,424 bytes submitted to image APIs). Those are work/byte
counters, not measured GPU transfers. Timing overlaps and is not the reason
to activate an experimental API. See [the experiment decisions](../demo/MODERN_MAPLIBRE.md).

## Enforced budgets

Byte and structural budgets are centralized in [budgets.json](./budgets.json).

| Resource | Maximum | Recorded current |
| --- | ---: | ---: |
| ESM bundle, unminified | 160 KiB | 149,588 bytes |
| IIFE bundle, unminified | 176 KiB | 160,017 bytes |
| Type declarations | 64 KiB | 44,307 bytes |
| Compressed npm archive | 160 KiB | Checked by `test:package` |
| Unpacked npm files | 512 KiB | Checked by `test:package` |
| Default regular polygon GeoJSON sources | 1 | 1 |
| Default regular polygon layers, including selection | 7 | 6 |

Distinct dashed outlines can create additional groups. Whole-symbol SVG point
sources/symbol layers are outside the regular polygon budget. These budgets
do not bound arbitrary user-authored combinations or GPU memory. Reader/import
and sprite budgets are documented in [DEPLOYMENT.md](../demo/DEPLOYMENT.md).

CI uploads fresh benchmark JSON, logs and traces. Timings and heap values are
reported, not used as flaky machine-dependent pass/fail thresholds. Structural
and byte counters are checked on every benchmark/package run. Raise a budget
only alongside the design change, measurement and explanation that justify it.
