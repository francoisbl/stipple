import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const validGeoJson = fileURLToPath(new URL("./fixtures/two-polygons.geojson", import.meta.url));

async function open(page: Page) {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ body: "", contentType: "text/css" }));
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true");
}

test("can cancel a CPU-bound conversion, keep the map and start another import", async ({ page, context }) => {
  // A deterministic CPU-bound decoder exercises the actual dedicated worker.
  // No real Parquet bytes or network timing are needed for this lifecycle test.
  await context.route("https://cdn.jsdelivr.net/npm/hyparquet@1.27.1/+esm", (route) => route.fulfill({
    contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" },
    body: `export async function parquetMetadataAsync() { return { num_rows: 1 }; }
      export async function parquetReadObjects() {
        const started = performance.now();
        while (performance.now() - started < 8000) {}
        return [];
      }`,
  }));
  await context.route("https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.1/+esm", (route) => route.fulfill({
    contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" }, body: "export const compressors = {};",
  }));
  await open(page);
  await page.locator("#vectorFile").setInputFiles({ name: "slow.parquet", mimeType: "application/octet-stream", buffer: Buffer.from("PAR1") });
  await expect(page.locator("#vectorImportStatus")).toHaveText("Decoding GeoParquet geometry…");
  await expect(page.locator("#importVectorRail")).toBeDisabled();
  const started = Date.now();
  await page.locator("#zoomInBtn").click();
  await page.getByRole("button", { name: "Cancel import", exact: true }).click();
  await expect(page.locator("#vectorImportProgress")).toBeHidden();
  expect(Date.now() - started).toBeLessThan(5000);
  await expect(page.locator("#toast")).toHaveText("Import cancelled");
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
  await expect.poll(() => page.workers().some((worker) => worker.url().includes("vector-worker.js"))).toBe(false);

  await page.locator("#vectorFile").setInputFiles(validGeoJson);
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await expect(page.locator("#importVectorRail")).toBeEnabled();
  await page.locator("#vectorFile").setInputFiles({ name: "bad.geojson", mimeType: "application/json", buffer: Buffer.from("not JSON") });
  await expect(page.locator("#toast")).toHaveText("This file is not valid JSON");
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await expect(page.locator("#vectorImportProgress")).toBeHidden();
});

test("recovers after a worker crash without replacing the current dataset", async ({ page, context }) => {
  await context.route("**/io/vector-worker.js", (route) => route.fulfill({
    contentType: "text/javascript", body: 'throw new Error("test worker crash");',
  }));
  await open(page);
  await page.locator("#vectorFile").setInputFiles(validGeoJson);
  await expect(page.locator("#toast")).toContainText("The import worker stopped");
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
  await expect(page.locator("#importVectorRail")).toBeEnabled();
  await context.unroute("**/io/vector-worker.js");
  await page.locator("#vectorFile").setInputFiles(validGeoJson);
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
});

test("converts KML using the real GDAL runtime inside the import worker", async ({ page }) => {
  test.skip(process.env.E2E_EXTERNAL_READERS !== "1", "Opt-in download of the pinned GDAL WASM reader");
  test.setTimeout(180_000);
  await open(page);
  await page.locator("#vectorFile").setInputFiles({
    name: "polygon.kml", mimeType: "application/vnd.google-earth.kml+xml",
    buffer: Buffer.from(`<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Worker polygon</name><Polygon><outerBoundaryIs><LinearRing><coordinates>4,50 5,50 5,51 4,51 4,50</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`),
  });
  await expect(page.locator("#srcHint")).toContainText("polygon.kml", { timeout: 170_000 });
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
  await expect(page.locator("#vectorImportProgress")).toBeHidden();
});

for (const format of ["gpkg", "shp", "parquet"]) {
  test(`reads a real ${format} dataset in the import worker`, async ({ page }) => {
    test.skip(process.env.E2E_EXTERNAL_READERS !== "1", "Opt-in download of pinned format readers");
    test.setTimeout(180_000);
    await open(page);
    const parts = format === "shp" ? ["shp", "shx", "dbf", "prj"] : [format];
    await page.locator("#vectorFile").setInputFiles(parts.map((part) =>
      fileURLToPath(new URL(`./fixtures/two-polygons.${part}`, import.meta.url)),
    ));
    await expect(page.locator("#polygonCount")).toHaveText("2 polygons", { timeout: 170_000 });
    await expect(page.locator("#srcHint")).toContainText(`two-polygons.${format}`);
    await expect(page.locator("#vectorImportProgress")).toBeHidden();
  });
}
