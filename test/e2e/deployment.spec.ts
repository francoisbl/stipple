import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { playgroundCsp } from "../../scripts/csp-profile.mjs";

async function configurePolicy(page: Page) {
  const html = await readFile(new URL("../../_site/index.html", import.meta.url), "utf8");
  const policy = playgroundCsp(html);
  const importPolicy = playgroundCsp(html, { importWorker: true });
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).origin === "http://127.0.0.1:4173" &&
        (request.resourceType() === "document" || /(?:vector-worker\.js|maplibre-gl-worker\.mjs)$/.test(request.url()))) {
      const response = await route.fetch();
      const selectedPolicy = request.url().endsWith("vector-worker.js") ? importPolicy : policy;
      return route.fulfill({ response, headers: { ...response.headers(), "Content-Security-Policy": selectedPolicy } });
    }
    return route.continue();
  });
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ body: "", contentType: "text/css" }));
  await page.addInitScript(() => {
    (window as any).__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => (window as any).__cspViolations.push({
      directive: event.violatedDirective, blocked: event.blockedURI,
    }));
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return async () => {
    expect(await page.evaluate(() => (window as any).__cspViolations)).toEqual([]);
    expect(errors).toEqual([]);
  };
}

async function openPlayground(page: Page) {
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true");
}

test("runs the documented runtime example under CSP", async ({ page }) => {
  const verify = await configurePolicy(page);
  await page.goto("/examples/runtime.html");
  await expect(page.locator("#status")).toHaveText("Pattern installed");
  await expect(page.locator("canvas")).toBeVisible();
  await verify();
});

test("loads local MapLibre, rasterizes SVG, imports and exports with document/worker CSP", async ({ page }) => {
  const verify = await configurePolicy(page);
  await openPlayground(page);
  await page.getByRole("button", { name: "SVG motifs", exact: true }).click();
  await page.locator("#vectorFile").setInputFiles(fileURLToPath(new URL("./fixtures/two-polygons.geojson", import.meta.url)));
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await page.locator("#exportFooterBtn").click();
  const pending = page.waitForEvent("download");
  await page.locator("#downloadSpriteBtn").click();
  expect((await pending).suggestedFilename()).toBe("maplibre-sprite.zip");
  await verify();
});

for (const format of ["kml", "gpkg", "shp", "parquet"]) {
  test(`loads the real ${format} reader under the documented CSP`, async ({ page }) => {
    test.skip(process.env.E2E_EXTERNAL_READERS !== "1", "Opt-in downloads of pinned readers and WASM");
    test.setTimeout(180_000);
    const verify = await configurePolicy(page);
    await openPlayground(page);
    if (format === "kml") {
      await page.locator("#vectorFile").setInputFiles({ name: "csp.kml", mimeType: "application/vnd.google-earth.kml+xml",
        buffer: Buffer.from('<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>4,50 5,50 5,51 4,51 4,50</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>') });
    } else {
      const parts = format === "shp" ? ["shp", "shx", "dbf", "prj"] : [format];
      await page.locator("#vectorFile").setInputFiles(parts.map((part) => fileURLToPath(new URL(`./fixtures/two-polygons.${part}`, import.meta.url))));
    }
    await expect(page.locator("#vectorImportProgress")).toBeHidden({ timeout: 170_000 });
    const feedback = await page.locator("#toast").textContent();
    if (format === "kml") await expect(page.locator("#srcHint"), feedback || "KML import did not commit").toContainText("csp.kml");
    else await expect(page.locator("#polygonCount"), feedback || "Import did not commit").toHaveText("2 polygons");
    await verify();
  });
}
