# Shared polygon rendering measurements

Local Chromium headless samples, on the same machine and with MapLibre 6.22.0.
The input is an 8 × 8 grid of 64 five-vertex polygons, using the default Stipple
style. The basemap and fonts are offline; no remote tiles affect these numbers.

| Metric | Previous architecture | Shared polygons |
| --- | ---: | ---: |
| Polygon GeoJSON sources | 64 | 1 |
| Polygon layers | 384 | 6 |
| Import to map idle | 1,124 ms | 470 ms |
| Main-thread JS heap before import, after GC | 11,464,292 bytes | 11,648,276 bytes |
| Main-thread JS heap after import, after GC | 16,643,392 bytes | 12,820,076 bytes |
| Incremental main-thread JS heap | 5,179,100 bytes | 1,171,800 bytes |
| Mean interval over 30 repaint frames | 46.69 ms | 16.52 ms |

These are individual diagnostic samples, not statistical guarantees. Import
timing includes Playwright file upload, editor updates, the fit animation and
waiting for MapLibre's idle event. Heap figures come from Chromium CDP after
explicit garbage collection and exclude worker heaps, native allocations and
GPU memory. Frame intervals come from requestAnimationFrame while requesting
repaints of a stationary map; they are not a pan/zoom stress test.

Earlier timing-only samples were 1,422 ms before versus 467–696 ms after.
The final full-suite run measured 468 ms, six layers, one source and an
incremental JS heap of 1,400,908 bytes (16.09 ms mean frame interval).
CI checks structural limits, not machine-dependent timing or memory thresholds.

For repeated measurements of the final modernization worktree, use the
[benchmark runner and reports](../benchmarks/README.md). Three fresh samples
give medians of 1,063 → 482 ms, 5,430,896 → 1,153,188 incremental main-thread
heap bytes, and 48.30 → 15.92 ms repaint frame intervals. Those reports record
the dirty worktree, environment and raw samples; the single samples above
remain the original task-4 measurements.

The editor now uses only an outline to identify the active single pattern,
without dimming other polygons. Removing the two dimming layers reduces the
default shared layer count from six to four; the measurements above describe
the earlier implementation.

## Reproduce

Install the project's dependencies and Playwright Chromium, then run:

```bash
npx playwright test test/e2e/polygon-performance.spec.ts --project=chromium
```

For the historical architecture, using the recorded repository revision:

```bash
E2E_POLYGON_BASELINE_REF=71e0789bb379a7bb6c2be7b2fc56fde509641e8e npx playwright test test/e2e/polygon-performance.spec.ts --project=chromium
```

The baseline loads that revision's app.js through a test-only request route,
with the same offline basemap and initialization marker. It uses today's local
MapLibre build and leaves the working files unchanged. Structural assertions
for shared layers are skipped only for this historical comparison.

Each run attaches a JSON measurement record to the Playwright result. The
normal run also verifies independent colors, solid and repeating fills,
ground-scaled zoom stops, distinct dash arrays, map picking and restoration
between single, categorized and graduated contexts. Separate browser tests
cover mixed SVG/font presets, sample deletion and static ZIP export.
