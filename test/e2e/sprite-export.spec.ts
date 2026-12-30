import { expect, test, type Browser, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const origin = "http://127.0.0.1:4173";
const root = "maplibre-sprite/";

function captureErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  return errors;
}

async function openPlayground(page: Page) {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true", { timeout: 20_000 });
}

async function downloadSprite(page: Page) {
  await page.locator("#exportFooterBtn").click();
  const pending = page.waitForEvent("download");
  await page.locator("#downloadSpriteBtn").click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("maplibre-sprite.zip");
  const bytes = await readFile((await download.path())!);
  const files = new Map<string, Buffer>();
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    expect(bytes.readUInt16LE(offset + 8)).toBe(0); // Stored ZIP.
    const length = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26), extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.toString("utf8", offset + 30, offset + 30 + nameLength);
    const start = offset + 30 + nameLength + extraLength;
    files.set(name, bytes.subarray(start, start + length));
    offset = start + length;
  }
  expect([...files.keys()].sort()).toEqual(["README.md", "layers.json", "sprite.json", "sprite.png", "sprite@2x.json", "sprite@2x.png", "style.json"].map((name) => root + name).sort());
  const base = JSON.parse(files.get(root + "sprite.json")!.toString());
  const retina = JSON.parse(files.get(root + "sprite@2x.json")!.toString());
  const png = files.get(root + "sprite.png")!, png2 = files.get(root + "sprite@2x.png")!;
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(png2.readUInt32BE(16)).toBe(png.readUInt32BE(16) * 2);
  expect(png2.readUInt32BE(20)).toBe(png.readUInt32BE(20) * 2);
  expect(Object.keys(base).sort()).toEqual(Object.keys(retina).sort());
  for (const [id, value] of Object.entries(base) as [string, any][]) {
    expect(value.pixelRatio).toBe(1);
    expect(value.sdf).toBe(false);
    expect(retina[id]).toEqual({ x: value.x * 2, y: value.y * 2, width: value.width * 2, height: value.height * 2, pixelRatio: 2, sdf: false });
    expect(value.x + value.width).toBeLessThan(png.readUInt32BE(16));
    expect(value.y + value.height).toBeLessThan(png.readUInt32BE(20));
  }
  const style = JSON.parse(files.get(root + "style.json")!.toString());
  // The editing outline belongs to the playground, never to the exported map.
  expect(JSON.stringify(style)).not.toContain("feature-state");
  expect(style.layers.some((layer: any) => layer.id === "stipple-polygons-selection")).toBe(false);
  return { files, ids: Object.keys(base).sort(), style };
}

async function consumeSprite(browser: Browser, files: Map<string, Buffer>, ids: string[], pixelRatio: number) {
  const context = await browser.newContext({ deviceScaleFactor: pixelRatio, viewport: { width: 800, height: 600 } });
  try {
    const requests: string[] = [];
    await context.route("**/exported-sprite/**", (route) => {
      const filename = new URL(route.request().url()).pathname.split("/").at(-1)!;
      requests.push(filename);
      let body = files.get(root + filename)!;
      if (filename === "style.json") {
        const style = JSON.parse(body.toString());
        // The only documented deployment setting: the absolute hosting URL.
        style.sprite = `${origin}/exported-sprite/sprite`;
        body = Buffer.from(JSON.stringify(style));
      }
      return route.fulfill({ body, contentType: filename.endsWith(".png") ? "image/png" : "application/json" });
    });
    const page = await context.newPage();
    const errors = captureErrors(page);
    const scripts: string[] = [];
    page.on("request", (request) => { if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname); });
    await page.goto("/test/e2e/fixtures/sprite-consumer.html");
    await expect(page.locator("html")).toHaveAttribute("data-sprite-ready", "true");
    const result = await page.evaluate(() => (window as any).__spriteResult);
    expect(result.images).toEqual(ids);
    expect(result.features).toBeGreaterThan(0);
    expect(result.pixelRatio).toBe(pixelRatio);
    const suffix = pixelRatio === 2 ? "@2x" : "";
    expect(requests.sort()).toEqual([`sprite${suffix}.json`, `sprite${suffix}.png`, "style.json"].sort());
    expect(scripts.some((path) => path.startsWith("/dist/") || path.startsWith("/_site/") || path.startsWith("/demo/"))).toBe(false);
    expect(errors).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}

for (const pixelRatio of [1, 2]) {
  test(`exports ground-scale variants consumed directly by MapLibre at ${pixelRatio}x`, async ({ page, browser }) => {
    const errors = captureErrors(page);
    await openPlayground(page);
    await page.getByRole("button", { name: "Line patterns", exact: true }).click();
    await page.locator("#patColorHex").fill("#1f4e79");
    await page.locator("details:has(#textureScaleControl) > summary").click();
    await page.locator('[data-geometric-scale-mode="map"]').click();
    const { files, ids, style } = await downloadSprite(page);
    expect(ids.length).toBeGreaterThan(1);
    expect(JSON.stringify(style.layers)).toContain('["zoom"]');
    const result = await consumeSprite(browser, files, ids, pixelRatio);
    expect(result.bluePixels).toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });
}

for (const mode of ["Categorized", "Graduated", "Diverging"]) {
  test(`exports a ${mode.toLowerCase()} style with matching example properties`, async ({ page, browser }) => {
    const errors = captureErrors(page);
    await openPlayground(page);
    await page.getByRole("button", { name: mode === "Diverging" ? "Graduated" : mode, exact: true }).click();
    if (mode === "Diverging") await page.getByRole("button", { name: "Diverging", exact: true }).click();
    const { files, ids, style } = await downloadSprite(page);
    const features = style.sources.polygons.data.features;
    expect(features).toHaveLength(mode === "Categorized" ? 11 : 5);
    expect(features.every((feature: any) => Object.hasOwn(feature.properties, mode === "Categorized" ? "category" : "step"))).toBe(true);
    expect(JSON.stringify(style)).not.toContain("metadata");
    expect(ids.length).toBeGreaterThan(1);
    const result = await consumeSprite(browser, files, ids, 2);
    expect(result.values.sort()).toEqual(features.map((feature: any) => feature.properties.category ?? feature.properties.step).sort());
    expect(errors).toEqual([]);
  });
}

test("exports a solid fill as a valid style with empty sprites", async ({ page, browser }) => {
  const errors = captureErrors(page);
  await openPlayground(page);
  await page.getByRole("button", { name: "Solid fill", exact: true }).click();
  const { files, ids } = await downloadSprite(page);
  expect(ids).toEqual([]);
  await consumeSprite(browser, files, ids, 1);
  expect(errors).toEqual([]);
});

test("rejects whole-symbol placement and keeps the sprite action usable", async ({ page }) => {
  await openPlayground(page);
  await page.getByRole("button", { name: "SVG motifs", exact: true }).click();
  await page.locator("[data-svg-section-tab=scale]").click();
  await page.locator("#svgBoundarySeg [data-boundary-mode=whole]").click();
  await page.locator("#exportFooterBtn").click();
  let downloaded = false;
  page.on("download", () => { downloaded = true; });
  await page.locator("#downloadSpriteBtn").click();
  await expect(page.locator("#toast")).toContainText("cannot be exported as a repeating sprite");
  await expect(page.locator("#downloadSpriteBtn")).toBeEnabled();
  expect(downloaded).toBe(false);
});
