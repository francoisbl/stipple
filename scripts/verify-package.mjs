import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, readFile, writeFile, mkdir, mkdtemp, rm, symlink, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "artifacts/package");
await mkdir(output, { recursive: true });
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const packed = JSON.parse(execFileSync(npm, ["pack", "--ignore-scripts", "--json", "--pack-destination", output], {
  cwd: root, encoding: "utf8", maxBuffer: 2 * 1024 ** 2,
}))[0];
const budgets = JSON.parse(await readFile(resolve(root, "benchmarks/budgets.json"), "utf8"));
assert(packed.size <= budgets.packageBytes, "Compressed npm package exceeds its byte budget");
assert(packed.unpackedSize <= budgets.unpackedBytes, "Unpacked npm package exceeds its byte budget");
const files = new Map(packed.files.map((file) => [file.path, file]));
for (const [path, maximum] of Object.entries(budgets.files)) {
  assert(files.has(path), `Missing published file: ${path}`);
  assert(files.get(path).size <= maximum, `${path} exceeds its byte budget`);
}
for (const path of ["README.md", "LICENSE", "package.json", "CHANGELOG.md", "MIGRATION.md", "schema/pattern-metadata-v1.schema.json"]) {
  assert(files.has(path), `Missing package documentation/schema: ${path}`);
}
for (const path of files.keys()) assert(/^(dist\/|schema\/|README\.md$|LICENSE$|package\.json$|CHANGELOG\.md$|MIGRATION\.md$)/.test(path), `Unexpected published file: ${path}`);
const temporary = await mkdtemp(join(tmpdir(), "stipple-package-"));
let runtime;
const browser = process.argv.includes("--browser");
try {
  await writeFile(join(temporary, "package.json"), JSON.stringify({ private: true, type: "module" }));
  execFileSync(npm, ["install", "--ignore-scripts", "--legacy-peer-deps", "--offline", "--no-audit", "--no-fund",
    "--cache", join(temporary, "npm-cache"), resolve(output, packed.filename)], { cwd: temporary, stdio: "pipe" });
  assert(!(await lstat(join(temporary, "node_modules/stipple-maplibre"))).isSymbolicLink(), "Install the archive, not a workspace link");
  await cp(resolve(root, "test/package/runtime.mjs"), join(temporary, "runtime.mjs"));
  runtime = JSON.parse(execFileSync(process.execPath, ["runtime.mjs"], { cwd: temporary, encoding: "utf8" }));
  // Only the peer's already installed types are linked. The library under test
  // remains the isolated tarball, and no registry access is needed.
  await symlink(resolve(root, "node_modules/maplibre-gl"), join(temporary, "node_modules/maplibre-gl"), "junction");
  await mkdir(join(temporary, "node_modules/@types"));
  await symlink(resolve(root, "node_modules/@types/geojson"), join(temporary, "node_modules/@types/geojson"), "junction");
  await cp(resolve(root, "test/package/consumer.ts"), join(temporary, "consumer.ts"));
  await writeFile(join(temporary, "tsconfig.json"), JSON.stringify({ compilerOptions: {
    target: "ES2020", module: "ESNext", moduleResolution: "Bundler", lib: ["ES2020", "DOM"],
    strict: true, noEmit: true, skipLibCheck: false, types: ["geojson"],
  }, files: ["consumer.ts"] }));
  try {
    execFileSync(process.execPath, [resolve(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"], {
      cwd: temporary, encoding: "utf8", stdio: "pipe",
    });
  } catch (error) { throw new Error(`Packed TypeScript consumer failed:\n${error.stdout || error.message}`); }
  if (browser) execFileSync(process.execPath, [resolve(root, "node_modules/@playwright/test/cli.js"), "test",
    "test/e2e/compatibility.spec.ts", "--project=chromium", "--reporter=list", `--output=${resolve(output, "browser-results")}`], {
    cwd: root, stdio: "inherit", env: { ...process.env, E2E_SKIP_PAGES: "1", E2E_REUSE_SERVER: "0",
      E2E_PACKED_ENTRY: join(temporary, "node_modules/stipple-maplibre/dist/index.js") },
  });
} finally { await rm(temporary, { recursive: true, force: true }); }
const result = { name: packed.name, version: packed.version, filename: packed.filename, size: packed.size,
  integrity: packed.integrity,
  unpackedSize: packed.unpackedSize, files: [...files.keys()], runtime,
  types: { module: "ESNext", moduleResolution: "Bundler", strict: true, skipLibCheck: false }, offlineInstall: true, browser,
  peerVersion: JSON.parse(await readFile(resolve(root, "node_modules/maplibre-gl/package.json"), "utf8")).version };
await writeFile(resolve(output, "report.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
