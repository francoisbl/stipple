import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

function captureErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  return errors;
}

test("installs a real pattern with the selected MapLibre major", async ({ page }) => {
  const expectedMajor = process.env.MAPLIBRE_EXPECTED_MAJOR || "6";
  const errors = captureErrors(page);
  if (process.env.E2E_PACKED_ENTRY) {
    const body = await readFile(process.env.E2E_PACKED_ENTRY);
    await page.route("**/dist/index.js", (route) => route.fulfill({ contentType: "text/javascript", body }));
  }

  await page.goto("/test/e2e/fixtures/compatibility.html");
  const status = page.locator("#status");
  try {
    await expect(status).toHaveText(/ready|failed/, { timeout: 15_000 });
  } catch (error) {
    throw new Error(`${error}\nBrowser errors during startup:\n${errors.join("\n") || "(none captured)"}`);
  }
  expect(await status.textContent(), errors.join("\n")).toBe("ready");
  const result = await page.evaluate(() => (
    window as typeof window & {
      __stippleCompatibility: {
        imageInstalled: boolean;
        layerInstalled: boolean;
        packageVersion: string;
        runtimeVersion: string;
      };
    }
  ).__stippleCompatibility);

  expect(result.packageVersion).toMatch(new RegExp(`^${expectedMajor}\\.`));
  expect(result.runtimeVersion).toBe(result.packageVersion);
  expect(result.imageInstalled).toBe(true);
  expect(result.layerInstalled).toBe(true);
  expect(errors).toEqual([]);
});
