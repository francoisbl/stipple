import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const geoJsonFixture = fileURLToPath(
  new URL("./fixtures/two-polygons.geojson", import.meta.url),
);

function captureErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  return errors;
}

async function openPlayground(page: Page): Promise<void> {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({
    body: "",
    contentType: "text/css",
    status: 200,
  }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => undefined },
    });
  });
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true", {
    timeout: 20_000,
  });
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
}

test("edits a pattern, imports GeoJSON and exports MapLibre code", async ({ page }) => {
  const errors = captureErrors(page);
  await openPlayground(page);

  await page.locator("#vectorFile").setInputFiles(geoJsonFixture);
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await expect(page.locator("#srcHint")).toContainText("two-polygons.geojson");

  await page.getByRole("button", { name: "Line patterns" }).click();
  await expect(page.locator("#patternPills [data-pattern-family=lines]")).toHaveClass(/active/);
  await page.locator("#patColorHex").fill("#1f4e79");
  await expect(page.locator("#patColor")).toHaveValue("#1f4e79");

  await page.locator("#exportFooterBtn").click();
  await expect(page.locator("#exportDrawer")).toBeVisible();
  await page.locator("#exportJsBtn").click();
  await expect(page.locator("#ioArea")).toHaveValue(/addPatternFill/);
  await expect(page.locator("#ioArea")).toHaveValue(/#1f4e79/i);

  const downloadPending = page.waitForEvent("download");
  await page.locator("#downloadBundleBtn").click();
  const download = await downloadPending;
  expect(download.suggestedFilename()).toBe("maplibre-pattern-fill.zip");
  const path = await download.path();
  expect(path).not.toBeNull();
  const zip = await readFile(path!);
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  expect(zip.toString("utf8")).toContain("maplibre-pattern-fill/style.json");
  expect(zip.toString("utf8")).toContain("maplibre-pattern-fill/images.json");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true");
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await expect(page.locator("#patColorHex")).toHaveValue("#1f4e79");

  expect(errors).toEqual([]);
});

test("keeps the essential editor layout stable", async ({ browserName, page }) => {
  test.skip(browserName !== "chromium", "One canonical visual baseline is sufficient");
  const errors = captureErrors(page);
  await openPlayground(page);

  await expect(page.locator("#panel")).toHaveScreenshot("playground-panel.png", {
    animations: "disabled",
    caret: "hide",
    maxDiffPixelRatio: 0.05,
    scale: "css",
  });
  expect(errors).toEqual([]);
});

test("preserves mixed thematic styles and adding or removing samples", async ({ page }) => {
  const errors = captureErrors(page);
  await openPlayground(page);
  await page.getByRole("button", { name: "Categorized", exact: true }).click();
  await expect(page.locator("#designLegendItems .design-legend-item")).toHaveCount(11);
  await page.locator("#exportFooterBtn").click();
  await page.locator("#copyConfigBtn").click();
  const categorized = JSON.parse(await page.locator("#ioArea").inputValue());
  expect(categorized.kind).toBe("pattern-set");
  expect(categorized.entries).toHaveLength(11);
  await page.locator("#exportDrawerClose").click();
  await page.getByRole("button", { name: "Graduated", exact: true }).click();
  await expect(page.locator("#designLegendItems .design-legend-item")).toHaveCount(5);
  await page.getByRole("button", { name: "Single pattern", exact: true }).click();
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
  await page.locator("#designLegendAdd").click();
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await page.locator("#designLegendRemove").click();
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
  await page.getByRole("button", { name: "SVG motifs", exact: true }).click();
  await page.locator("[data-svg-section-tab=scale]").click();
  await page.locator("#svgBoundarySeg [data-boundary-mode=whole]").click();
  await expect(page.locator("#svgBoundarySeg [data-boundary-mode=whole]")).toHaveClass(/active/);
  await page.getByRole("button", { name: "Line patterns", exact: true }).click();
  await expect(page.locator("#patternPills [data-pattern-family=lines]")).toHaveClass(/active/);
  expect(errors).toEqual([]);
});
