import { expect, test } from "@playwright/test";

for (const [scenario, strategy] of [["catalog", "auto"], ["catalog", "eager"], ["tint", "sdf"], ["tint", "rgba"], ["blend", "auto"]]) {
  test(`evaluates modern MapLibre ${scenario}/${strategy} with a compatible fallback`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.setViewportSize({ width: 640, height: 480 });
    await page.goto(`/test/e2e/fixtures/modern-maplibre.html?scenario=${scenario}&strategy=${strategy}`);
    await expect(page.locator("html")).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    const metrics = await page.evaluate(() => (window as any).__modernMetrics);
    const expectedMajor = process.env.MAPLIBRE_EXPECTED_MAJOR || "6";
    expect(metrics.version).toMatch(new RegExp(`^${expectedMajor}\\.`));
    if (scenario === "catalog") {
      const lazy = strategy !== "eager" && metrics.capabilities.resolver;
      expect(metrics.mode).toBe(lazy ? "lazy-resolver" : "eager-fallback");
      expect(metrics.generated).toBe(lazy ? 1 : 64);
      expect(metrics.submittedRgbaBytes).toBe((lazy ? 1 : 64) * 128 * 128 * 4);
      const revealed = await page.evaluate(() => (window as any).lab.reveal());
      expect(revealed.generated).toBe(64);
    } else if (scenario === "tint") {
      const sdf = strategy === "sdf" && metrics.capabilities.sdfFill;
      expect(metrics.mode).toBe(sdf ? "sdf" : "rgba-fallback");
      expect(metrics.generated).toBe(sdf ? 1 : 61);
      expect(metrics.imageMutations).toBe(sdf ? 1 : 61);
      expect(metrics.before.count).toBeGreaterThan(100);
      expect(metrics.after.count).toBeGreaterThan(100);
      expect(metrics.before.g).toBeGreaterThan(metrics.before.r + 20);
      expect(metrics.after.r).toBeGreaterThan(metrics.after.g + 20);
    } else {
      expect(metrics.mode).toBe(metrics.capabilities.layerBlend ? "multiply" : "normal-fallback");
      if (metrics.capabilities.layerBlend) expect(metrics.normal[0] - metrics.multiply[0]).toBeGreaterThan(20);
      else expect(metrics.multiply).toEqual(metrics.normal);
      expect(metrics.blue[2]).toBeGreaterThan(metrics.blue[0] + 30);
    }
    await testInfo.attach("modern-maplibre-measurements", {
      contentType: "application/json", body: Buffer.from(JSON.stringify(metrics, null, 2)),
    });
    console.log("MODERN_MAPLIBRE", JSON.stringify(metrics));
    await page.evaluate(() => (window as any).lab.dispose());
    expect(errors).toEqual([]);
  });
}
