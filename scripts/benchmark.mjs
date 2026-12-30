import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir, open, stat } from "node:fs/promises";
import { cpus, platform, release, arch, totalmem } from "node:os";
import { resolve, dirname, basename, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let samples = 3, output = resolve(root, "artifacts/benchmarks/current.json");
for (const argument of process.argv.slice(2)) {
  if (argument.startsWith("--samples=")) samples = Number(argument.slice(10));
  else if (argument.startsWith("--output=")) output = resolve(argument.slice(9));
  else throw new Error(`Unknown benchmark argument: ${argument}`);
}
assert(Number.isInteger(samples) && samples >= 1 && samples <= 10, "Use 1–10 benchmark samples");
const directory = dirname(output);
await mkdir(directory, { recursive: true });
const stem = basename(output, extname(output));
const reportFile = resolve(directory, `${stem}.playwright.json`), logFile = resolve(directory, `${stem}.log`);
const log = await open(logFile, "w");
console.log(`Running ${samples} samples of six Chromium scenarios…`);
let exitCode;
try {
  exitCode = await new Promise((resolveExit, reject) => {
    const child = spawn(process.execPath, [resolve(root, "node_modules/@playwright/test/cli.js"), "test",
      "test/e2e/polygon-performance.spec.ts", "test/e2e/modern-maplibre.spec.ts", "--project=chromium",
      `--repeat-each=${samples}`, "--workers=1", "--retries=0", "--reporter=json",
      `--output=${resolve(directory, `${stem}-test-results`)}`], {
      cwd: root, env: { ...process.env, E2E_REUSE_SERVER: "0", PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile },
      stdio: ["ignore", log.fd, log.fd],
    });
    child.once("error", reject);
    child.once("close", resolveExit);
  });
} finally { await log.close(); }
assert.equal(exitCode, 0, `Benchmark tests failed; inspect ${logFile} and ${reportFile}`);
const report = JSON.parse(await readFile(reportFile, "utf8"));
const records = [];
async function visit(suite) {
  for (const spec of suite.specs ?? []) for (const test of spec.tests) for (const result of test.results) {
    assert.equal(result.status, "passed", `${spec.title} did not pass`);
    for (const attachment of result.attachments ?? []) {
      if (!["polygon-performance", "modern-maplibre-measurements"].includes(attachment.name)) continue;
      const bytes = attachment.body ? Buffer.from(attachment.body, "base64") : await readFile(attachment.path);
      const values = JSON.parse(bytes.toString());
      records.push({ scenario: attachment.name === "polygon-performance" ? "polygons" : values.scenario,
        mode: attachment.name === "polygon-performance" ? "shared-polygons" : values.mode, values });
    }
  }
  for (const child of suite.suites ?? []) await visit(child);
}
for (const suite of report.suites) await visit(suite);
assert.equal(records.length, samples * 6, "Missing benchmark attachments");
const baselineRef = process.env.E2E_POLYGON_BASELINE_REF || null;
const budgets = JSON.parse(await readFile(resolve(root, "benchmarks/budgets.json"), "utf8"));
const bundles = {};
for (const [file, maximum] of Object.entries(budgets.files)) {
  const bytes = (await stat(resolve(root, file))).size;
  assert(bytes <= maximum, `${file} exceeds its ${maximum}-byte budget`);
  bundles[file] = { bytes, maximum };
}
const groups = {};
for (const record of records) {
  if (record.scenario === "polygons") {
    record.mode = baselineRef ? "historical-polygons" : "shared-polygons";
    if (!baselineRef) {
      assert.equal(record.values.geojsonSources, budgets.polygonSources);
      assert(record.values.polygonLayers <= budgets.defaultPolygonLayers);
    }
  }
  (groups[`${record.scenario}/${record.mode}`] ??= []).push(record.values);
}
const summarize = (values) => {
  const ordered = values.toSorted ? values.toSorted((a, b) => a - b) : [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return { min: ordered[0], median: ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2,
    max: ordered.at(-1) };
};
const scenarios = Object.fromEntries(Object.entries(groups).map(([name, values]) => [name, {
  samples: values,
  summary: Object.fromEntries(Object.keys(values[0]).filter((key) => values.every((sample) => typeof sample[key] === "number"))
    .map((key) => [key, summarize(values.map((sample) => sample[key]))])),
}]));
const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const maplibre = JSON.parse(await readFile(resolve(root, "node_modules/maplibre-gl/package.json"), "utf8"));
const artifact = {
  formatVersion: 1, generatedAt: new Date().toISOString(), sampleCount: samples, baselineRef,
  revision: { head: execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(),
    dirty: Boolean(execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).trim()) },
  environment: { platform: platform(), release: release(), arch: arch(), node: process.version,
    cpu: cpus()[0]?.model, logicalCpus: cpus().length, memoryGiB: Math.round(totalmem() / 1024 ** 3),
    packageVersion: packageJson.version, maplibre: maplibre.version, browser: "chromium",
    browserVersion: records.find(({ scenario }) => scenario === "polygons")?.values.browserVersion,
    reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, experimentViewport: { width: 640, height: 480 } },
  bundles, scenarios,
};
await writeFile(output, JSON.stringify(artifact, null, 2) + "\n");
console.log(`Saved ${records.length} measurements to ${output}`);
for (const [name, scenario] of Object.entries(scenarios)) console.log(name, JSON.stringify(scenario.summary));
