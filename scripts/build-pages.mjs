import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const projectRoot = new URL("../", import.meta.url);
const demoDirectory = new URL("demo/", projectRoot);
const outputDirectory = new URL("_site/", projectRoot);
const outputBundleDirectory = new URL("dist/", outputDirectory);
const outputMapLibreDirectory = new URL("vendor/maplibre-gl/", outputDirectory);
const mapLibreDistDirectory = new URL("node_modules/maplibre-gl/dist/", projectRoot);
const mapLibrePackage = JSON.parse(await readFile(
  new URL("node_modules/maplibre-gl/package.json", projectRoot),
  "utf8",
));
const mapLibreAssets = [
  "maplibre-gl.css",
  "maplibre-gl.mjs",
  "maplibre-gl-shared.mjs",
  "maplibre-gl-worker.mjs",
];

await rm(outputDirectory, { recursive: true, force: true });
await cp(demoDirectory, outputDirectory, { recursive: true });
await mkdir(outputBundleDirectory, { recursive: true });
await cp(
  new URL("dist/index.global.js", projectRoot),
  new URL("index.global.js", outputBundleDirectory),
);
await cp(new URL("dist/index.js", projectRoot), new URL("index.js", outputBundleDirectory));
const workerPath = new URL("io/vector-worker.js", outputDirectory);
const workerScript = await readFile(workerPath, "utf8");
if (!workerScript.includes('import("../../dist/index.js")')) {
  throw new Error("Could not prepare the vector import worker library path");
}
await writeFile(workerPath, workerScript.replace('import("../../dist/index.js")', 'import("../dist/index.js")'));
await mkdir(outputMapLibreDirectory, { recursive: true });
await Promise.all(mapLibreAssets.map((asset) => cp(
  new URL(asset, mapLibreDistDirectory),
  new URL(asset, outputMapLibreDirectory),
)));

const outputIndex = new URL("index.html", outputDirectory);
const sourceHtml = await readFile(outputIndex, "utf8");
const mapLibreCdnPrefix = `https://unpkg.com/maplibre-gl@${mapLibrePackage.version}/dist/`;
const deployedHtml = sourceHtml
  .replace("../dist/index.global.js", "./dist/index.global.js")
  .replaceAll(mapLibreCdnPrefix, "./vendor/maplibre-gl/");

if (
  !deployedHtml.includes("./dist/index.global.js") ||
  !deployedHtml.includes("./vendor/maplibre-gl/maplibre-gl.mjs") ||
  !deployedHtml.includes("./vendor/maplibre-gl/maplibre-gl.css") ||
  deployedHtml.includes(mapLibreCdnPrefix)
) {
  throw new Error("Could not prepare local browser assets in demo/index.html");
}

await writeFile(outputIndex, deployedHtml);
