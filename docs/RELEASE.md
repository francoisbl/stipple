# Release 0.6.0

## Scope and version

The manifest, lockfile, changelog and migration guide target **0.6.0**, dated
2026-12-30. This release contains the nine modernization tasks after 0.5.0.
The publication candidate is `artifacts/package/stipple-maplibre-0.6.0.tgz`;
its installed-archive checks are recorded in `artifacts/package/report.json`.
The version was absent from the public npm registry during preparation.

Preparation does not publish to npm, create/push a tag or deploy Pages.
The manual [publication workflow](../.github/workflows/publish.yml) performs
those npm checks again from the matching release tag before publishing its
verified archive. Pages deployment remains a separate operation.

Public helper signatures, canonical/v1 metadata formats and the `>=4 <7`
MapLibre peer range remain unchanged. Production rendering stays RGBA/eager.
The image resolver, SDF and blend/global-state work remains experimental and
must not be announced as an enabled npm capability.

## Reproduce the checks

Use the repository's Node 22 version and lockfile:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run validate
npm audit --audit-level=moderate
E2E_EXTERNAL_READERS=1 npm run test:e2e
npm run benchmark -- --samples=3
npm run test:package -- --browser
```

CI checks the unit tests, types and installed archive on both Node 22 and 24.
The publication workflow uses Node 24, including its verification job.

The reader-enabled browser command downloads pinned JS/WASM readers and converts
small original fixtures. It needs network access. Without `E2E_EXTERNAL_READERS`,
the regular browser suite keeps ordinary editor checks independent of reader
CDNs. Deployment tests apply a
generated document/worker CSP; accessibility tests run axe without exclusions.
Human assistive-technology/native zoom checks are separately documented in
[ACCESSIBILITY.md](../demo/ACCESSIBILITY.md), not claimed as automated certification.

Linux CI runs Firefox with an X display under `xvfb-run` so its real WebGL
context can initialize. Both CI and publication first check a real MapLibre
installation on Firefox/WebKit, then run the full suite. CI stops after the
first failed case (including its configured retry) and retains failure traces.

The compatibility CI job runs Chromium with MapLibre 4.7.1, 5.24.1 and 6.22.0,
including runtime installation, modern API fallbacks, direct sprite consumption
and the packed package. The editor remains on bundled 6.22.0 during SDK matrix
tests. The declared library engine is Node >=18; these repository verification
commands run on Node 22 and do not claim a fresh Node 18 runtime run.
The matrix verifies API compatibility; the dependency audit here covers the
locked 6.22.0 development tree.

## What the archive check verifies

`npm run test:package` builds fresh bundles and creates an actual `.tgz` with
`npm pack --ignore-scripts`. The checker validates required files and the byte
budgets, then installs that archive offline in a disposable project. Lifecycle
scripts and automatic peer installation are disabled for the isolated install.
It checks Node ESM rendering/determinism, canonical serialization, pattern
installation through a map adapter, the IIFE global, schema resolution and a
strict TypeScript consumer (`moduleResolution: Bundler`, `skipLibCheck: false`). The installed library is a
real extracted archive, not a link to this checkout. Only the already installed
MapLibre peer and its GeoJSON types are linked for the type check.

With `--browser`, a real MapLibre map in Chromium consumes the **installed
archive's** ESM bytes and verifies an installed image/layer. Browser output is
kept separate from the full-suite report. The temporary consumer is removed
even on failure; the archive and `artifacts/package/report.json` remain locally.
No registry credentials or registry upload are required by this check.

Published files are limited to the ESM/IIFE bundles, declarations, metadata
schema, README, license, changelog and migration guide. The playground, tests,
benchmarks, format readers and experimental modules are not runtime npm files.
MapLibre remains a peer, with no production npm dependencies added by this work.

## Evidence and known limits

### Release candidate 0.6.0

The versioned [candidate record](../benchmarks/results/release-0.6.0.json)
records checks performed after the version bump, separately from the earlier
SDK compatibility rehearsal. The generated `artifacts/package/report.json`
describes the exact archive currently on disk. Rebuilding after any change to
published files requires repeating the archive check and publication dry run.

| Check after the version bump | Result |
| --- | --- |
| Unit tests / TypeScript / bundles | 248 passed; typecheck/build passed |
| Chromium / Firefox / WebKit with real readers | 104 passed, 4 intentional skips, no failures or retries |
| Installed 0.6.0 archive with MapLibre 6.22.0 | Node ESM/IIFE, schema, strict Bundler types and Chromium passed |
| npm publication dry run | Passed; 9 files, matching archive/report integrity, no upload |
| Archive size | 87,205 compressed bytes / 388,217 unpacked bytes |
| Manual workflow checks | YAML/inline JS checked; matching tag accepted, branch/wrong tag rejected; not dispatched |
| Dependency audit | Moderate threshold passed; one accepted low advisory |

### Earlier modernization rehearsal (development version 0.5.0)

The [verification record](../benchmarks/results/validation.json) records the
earlier local run from the uncommitted modernization worktree:

| Check | Result |
| --- | --- |
| Unit tests / TypeScript / bundles | 248 tests passed; typecheck/build passed |
| Full browser run with real readers | 104 passed, 4 non-Chromium duplicate visual/performance cases skipped |
| Older SDK runtime/fallback/sprite scenarios | 13 passed on Chromium for each of MapLibre 4.7.1 and 5.24.1 |
| Installed archive | Same integrity on all three peers; Node ESM/IIFE, schema, strict Bundler types and real Chromium installation passed |
| npm audit at moderate threshold | Passed; one accepted low advisory |

Archive size: 87,227 compressed bytes / 388,249 unpacked bytes. Per-peer reports:
[4.7.1](../benchmarks/results/package-maplibre-4.json),
[5.24.1](../benchmarks/results/package-maplibre-5.json),
[6.22.0](../benchmarks/results/package-maplibre-6.json).
The generated archive is `artifacts/package/stipple-maplibre-0.5.0.tgz`.
This verifies the local development archive, not a new published 0.5.0 release.

### Supporting guides

- [Benchmark protocol, checked-in samples and budgets](../benchmarks/README.md)
- [Migration guide](../MIGRATION.md) and [runnable examples](../examples/README.md)
- [Deployment/CSP and import limits](../demo/DEPLOYMENT.md)
- [Sprite format and density limits](../demo/SPRITE_EXPORT.md)
- [Experimental API measurements and integration constraints](../demo/MODERN_MAPLIBRE.md)

`npm audit` retains one low-severity development-only [esbuild advisory](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr)
through tsup/vite. The affected Windows development-server behavior is not used by this
project's scripts. The accepted item is tracked in the
[modernization archive](./archive/MAPLIBRE_MODERNIZATION.md);
the moderate-or-higher audit gate remains enabled. Do not use a forced dependency
upgrade to suppress it without validating the build toolchain.

Strict NodeNext type resolution with MapLibre 5.24.1 reports TS2834 in its
transitive `@maplibre/geojson-vt` declarations. The consumer check uses the
repository's Bundler resolution profile, with declaration checking enabled.
This is an upstream type-profile limitation, separate from the verified browser
API compatibility; it is not hidden by `skipLibCheck` in the archive check.

Import limits bound inputs/results, not peak reader/WASM/browser/GPU memory.
Performance reports contain local samples, not universal timing promises. Sprite
examples require an absolute deployment URL and contain synthetic geometry.

## Rehearse publication locally

After `npm run test:package -- --browser`, simulate publication of the archive:

```sh
npm publish artifacts/package/stipple-maplibre-0.6.0.tgz --dry-run --json --access=public --tag=latest --provenance=false --registry=https://registry.npmjs.org > artifacts/package/publication-plan.json
```

The literal `--dry-run` prevents registry upload. Local provenance is disabled
only for this simulation because the workstation has no CI OIDC identity;
`publishConfig.provenance` and the real workflow both keep provenance enabled.
The JSON output lists the candidate files, size and integrity for review.
This command does not validate npm account permissions or issue an attestation.

## Configure npm trusted publishing

In the existing `stipple-maplibre` package settings on npm, configure a GitHub
Actions trusted publisher with these exact values:

| Field | Value |
| --- | --- |
| Organization or user | `francoisbl` |
| Repository | `stipple` |
| Workflow filename | `publish.yml` |
| Environment name | Leave empty; this workflow declares none |
| Allowed actions | Enable direct `npm publish` |

These account settings have not been checked or changed by local preparation.
See the [npm trusted-publishing instructions](https://docs.npmjs.com/trusted-publishers/).
The workflow uses a GitHub-hosted runner, Node 24 and checks npm >=11.5.1.
It requires no stored npm token. Only the publication job receives
`id-token: write`; dependency installation and tests run in a separate job.

## Publish when authorized

1. Review and commit the complete 0.6.0 source, including the publication
   workflow. Merge/push it to the default branch and confirm the CI matrix is
   green. Review any manual accessibility/deployment checks relevant to the
   release. The workflow must exist on the default branch before dispatch.
2. Tag that reviewed commit `v0.6.0` and push the tag. A push or tag alone does
   not invoke the publication workflow.
3. Explicitly dispatch the workflow **from the tag**:

   ```sh
   gh workflow run publish.yml --repo francoisbl/stipple --ref v0.6.0
   ```

   This is the actual npm publication action. The workflow rejects a branch
   dispatch or a tag inconsistent with the package/lockfile version. It runs
   unit/types/build, the audit gate, all three browsers with real readers and
   the installed-archive Chromium check. It then transfers the verified `.tgz`
   to the separate publication job, checks its integrity and publishes that
   exact archive publicly with the `latest` tag and provenance.
4. Confirm the registry result and provenance:

   ```sh
   npm view stipple-maplibre@0.6.0 version dist.integrity dist.attestations --json --registry=https://registry.npmjs.org
   ```

   Compare `dist.integrity` with the workflow's `npm-publication-candidate`
   artifact. The CI build can produce an archive different from a local
   rehearsal; its own checked report is the publication reference.
5. If deploying the playground, deploy the complete `_site/` build separately,
   generate its CSP header and verify configured basemap origins using the
   deployment guide.

The local candidate and the workflow are prepared here. No commit, release tag,
workflow dispatch, npm upload or Pages deployment is performed by preparation.
