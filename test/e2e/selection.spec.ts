import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const polygons = fileURLToPath(new URL("./fixtures/two-polygons.geojson", import.meta.url));

test("renders the active single pattern at its actual opacity on startup and after selection changes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript(() => {
    let library: unknown;
    Object.defineProperty(window, "maplibregl", {
      configurable: true,
      get: () => library,
      set(value) {
        library = { ...value, Map: new Proxy(value.Map, {
          construct(Target, args) {
            const map = new Target(...args);
            if (args[0].container === "map") (window as any).__selectionMap = map;
            return map;
          },
        }) };
      },
    });
  });
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true");

  async function activeFeatureIsRenderedAsSelected() {
    return page.evaluate(() => {
      const map = (window as any).__selectionMap;
      const selectedId = document.querySelector('.design-legend-main[aria-pressed="true"]')?.closest<HTMLElement>("[data-feature]")?.dataset.feature;
      const feature = map.queryRenderedFeatures().find((feature: any) =>
        feature.source === "stipple-polygons" && feature.properties.__stippleFeatureId === selectedId,
      );
      return feature != null && feature.id === selectedId &&
        map.getFeatureState({ source: "stipple-polygons", id: feature.id }).selected === true;
    });
  }

  await expect.poll(activeFeatureIsRenderedAsSelected).toBe(true);
  await page.locator("#vectorFile").setInputFiles(polygons);
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await page.getByRole("button", { name: "Solid fill", exact: true }).click();
  await page.locator("#patColorHex").fill("#ff0000");
  await expect.poll(activeFeatureIsRenderedAsSelected).toBe(true);

  // Wait for the real paint transition, not just the input or style value.
  const renderedColor = () => page.evaluate(() => new Promise<number[]>((resolve) => {
    const map = (window as any).__selectionMap;
    map.once("render", () => {
      const canvas = map.getCanvas(), gl = canvas.getContext("webgl2");
      const point = map.project([4.25, 50.85]);
      const pixel = new Uint8Array(4);
      gl.readPixels(Math.floor(point.x * canvas.width / canvas.clientWidth),
        canvas.height - 1 - Math.floor(point.y * canvas.height / canvas.clientHeight),
        1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      resolve([...pixel]);
    });
    map.triggerRepaint();
  }));
  await expect.poll(renderedColor).toEqual([255, 0, 0, 255]);

  await page.getByRole("button", { name: "Edit East", exact: true }).click();
  await expect(page.locator("#activePolygonLabel")).toHaveText("East");
  await expect.poll(activeFeatureIsRenderedAsSelected).toBe(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true");
  await expect(page.locator("#activePolygonLabel")).toHaveText("East");
  await expect.poll(activeFeatureIsRenderedAsSelected).toBe(true);
  expect(errors).toEqual([]);
});
