import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

async function pressTab(page: Page, backwards = false) {
  // macOS WebKit uses Option+Tab when full keyboard access is off in the host.
  const option = process.platform === "darwin" && test.info().project.name === "webkit" ? "Alt+" : "";
  await page.keyboard.press((backwards ? "Shift+" : "") + option + "Tab");
}

async function openPlayground(page: Page) {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.route(/https:\/\/(tile\.openstreetmap\.org|services\.arcgisonline\.com)\//, (route) => route.fulfill({
    contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9XuhzgQAAAABJRU5ErkJggg==", "base64"),
  }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
  });
  await page.goto("/_site/?basemap=neutral");
  await expect(page.locator("html")).toHaveAttribute("data-playground-ready", "true", { timeout: 20_000 });
}

async function scan(page: Page, state: string) {
  const result = await new AxeBuilder({ page }).analyze();
  return result.violations.map(({ id, impact, nodes }) => ({ state, id, impact, targets: nodes.map(({ target }) => target) }));
}

test("has no axe violations across the editor's visible states", async ({ page }) => {
  test.setTimeout(120_000);
  await openPlayground(page);
  const violations = await scan(page, "single");
  await page.getByRole("button", { name: "Background & outline", exact: true }).click();
  violations.push(...await scan(page, "appearance"));
  await page.getByRole("button", { name: "Pattern", exact: true }).click();
  await page.getByRole("button", { name: "Repeated text", exact: true }).click();
  for (const section of ["type", "spacing", "layout"]) {
    await page.locator(`[data-font-section-tab="${section}"]`).click();
    violations.push(...await scan(page, `text-${section}`));
  }
  await page.getByRole("button", { name: "SVG motifs", exact: true }).click();
  await page.locator("#motifFamilySelect").selectOption("custom");
  violations.push(...await scan(page, "custom-svg"));
  await page.locator("#motifFamilySelect").selectOption("vegetation");
  for (const section of ["appearance", "placement", "scale"]) {
    await page.locator(`[data-svg-section-tab="${section}"]`).click();
    violations.push(...await scan(page, `svg-${section}`));
  }
  await page.getByRole("button", { name: "Categorized", exact: true }).click();
  violations.push(...await scan(page, "categorized"));
  await page.getByRole("button", { name: "Graduated", exact: true }).click();
  await page.getByRole("button", { name: "Diverging", exact: true }).click();
  violations.push(...await scan(page, "graduated"));
  await page.locator("#exportFooterBtn").click();
  violations.push(...await scan(page, "export"));
  expect(violations).toEqual([]);
});

async function tabTo(page: Page, selector: string) {
  const target = page.locator(selector).first();
  const seen: string[] = [];
  for (let index = 0; index < 180; index++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    const backwards = await target.evaluate((element) => Boolean(document.activeElement?.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING));
    // Stay in document focus order; wrapping through browser chrome differs
    // between engines and is not part of the application's keyboard flow.
    await pressTab(page, backwards);
    seen.push(await page.evaluate(() => (document.activeElement as HTMLElement)?.id || document.activeElement?.tagName || "none"));
  }
  throw new Error(`Not reachable with Tab: ${selector}; focus sequence: ${seen.slice(0, 15).join(", ")}`);
}

test("supports keyboard editing, tab panels and active choice announcements", async ({ page }) => {
  await openPlayground(page);
  await pressTab(page);
  await expect(page.getByRole("link", { name: "Skip to style editor" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel")).toBeFocused();
  await pressTab(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-design-context="set"]')).toBeFocused();
  await expect(page.locator('[data-design-context="set"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#designLegendItems .design-legend-item")).toHaveCount(11);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-design-context="sequence"]')).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Home");
  await expect(page.locator('[data-design-context="pattern"]')).toBeFocused();
  await tabTo(page, "#fontModePill");
  await page.keyboard.press("Enter");
  await expect(page.locator("#fontModePill")).toHaveAttribute("aria-pressed", "true");
  await tabTo(page, "#font-tab-type");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#font-tab-spacing")).toBeFocused();
  await expect(page.locator("#font-tab-spacing")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#font-panel-type")).toBeHidden();
  await pressTab(page);
  await expect(page.locator("#fontSize")).toBeFocused();
  const size = Number(await page.locator("#fontSize").inputValue());
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#fontSize")).toHaveValue(String(size + 1));
  await pressTab(page, true);
  await page.keyboard.press("End");
  await expect(page.locator("#font-tab-layout")).toBeFocused();
  await page.keyboard.press("Home");
  await pressTab(page);
  await expect(page.locator("#fontText")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("Ab");
  await expect(page.locator("#fontText")).toHaveValue("Ab");
  await tabTo(page, "#svgModePill");
  await page.keyboard.press("Enter");
  await tabTo(page, "#svg-tab-appearance");
  await page.keyboard.press("End");
  await expect(page.locator("#svg-tab-scale")).toHaveAttribute("aria-selected", "true");
  await pressTab(page);
  await expect(page.locator('[data-boundary-mode="clip"]')).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.locator('[data-boundary-mode="whole"]')).toHaveAttribute("aria-pressed", "true");
});

test("keeps focus and state consistent in popovers and polygon selection", async ({ page }) => {
  await openPlayground(page);
  const violations = [];
  await tabTo(page, "#resourcesMenuButton");
  await page.keyboard.press("Enter");
  await expect(page.locator("#resourcesMenuPopover a").first()).toBeFocused();
  violations.push(...await scan(page, "resources"));
  await page.keyboard.press("Escape");
  await expect(page.locator("#resourcesMenuButton")).toBeFocused();
  await expect(page.locator("#resourcesMenuButton")).toHaveAttribute("aria-expanded", "false");
  await tabTo(page, "#layersTrigger");
  await page.keyboard.press("Enter");
  await expect(page.locator("#featureTableBody button").first()).toBeFocused();
  violations.push(...await scan(page, "layers"));
  await page.keyboard.press("Escape");
  await expect(page.locator("#layersTrigger")).toBeFocused();
  await tabTo(page, "#basemapTrigger");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[data-basemap="liberty"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[data-basemap="neutral"]')).toBeFocused();
  violations.push(...await scan(page, "basemap"));
  await page.keyboard.press("Enter");
  await expect(page.locator("#basemapTrigger")).toBeFocused();
  await expect(page.locator("#basemapTrigger")).toHaveAttribute("aria-expanded", "false");
  await tabTo(page, "#designLegendAdd");
  await page.keyboard.press("Enter");
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await tabTo(page, ".design-legend-main");
  await page.keyboard.press("Enter");
  await expect(page.locator(".design-legend-main").first()).toBeFocused();
  await expect(page.locator("#selectionStatus")).toContainText("selected. 2 polygons");
  await pressTab(page);
  await expect(page.locator(".legend-style-transfer-trigger")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Copy style", exact: true })).toBeFocused();
  violations.push(...await scan(page, "style-actions"));
  await page.keyboard.press("Enter");
  await expect(page.locator(".legend-style-transfer-trigger")).toBeFocused();
  await tabTo(page, "#exportFooterBtn");
  await page.keyboard.press("Enter");
  await expect(page.locator("#exportDrawerClose")).toBeFocused();
  await pressTab(page);
  await expect(page.locator("#exportJsBtn")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#toast")).toHaveAttribute("role", "status");
  await expect(page.locator("#toast")).toContainText("copied");
  await page.keyboard.press("Escape");
  await expect(page.locator("#exportFooterBtn")).toBeFocused();
  await expect(page.locator("#exportDrawer")).toBeHidden();
  await tabTo(page, "#panelResizer");
  const width = Number(await page.locator("#panelResizer").getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#panelResizer")).toHaveAttribute("aria-valuenow", String(width + 10));
  await tabTo(page, "#designLegendRemove");
  await page.keyboard.press("Enter");
  await expect(page.locator("#polygonCount")).toHaveText("1 polygon");
  await expect(page.locator("#designLegendAdd")).toBeFocused();
  // Keep the keyboard sequence continuous. WebKit GTK can retain a mouse
  // click's sequential-navigation starting point after closing a popover.
  await page.locator("#exportFooterBtn").click();
  await expect(page.locator("#exportDrawer")).toBeVisible();
  await page.locator("#exportFooterBtn").click();
  await expect(page.locator("#exportDrawer")).toBeHidden();
  expect(violations).toEqual([]);
});

test("reflows at 200 percent equivalent and 320px with accessible export controls", async ({ page }) => {
  await openPlayground(page);
  for (const viewport of [{ width: 720, height: 450 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow).toBe(false);
    await tabTo(page, "#exportFooterBtn");
    await page.keyboard.press("Enter");
    await expect(page.locator("#exportDrawerClose")).toBeFocused();
    await tabTo(page, "#downloadSpriteBtn");
    const box = await page.locator("#downloadSpriteBtn").boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    expect(await scan(page, `viewport-${viewport.width}`)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator("#exportFooterBtn")).toBeFocused();
    expect(await page.locator("#exportFooterBtn").evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  }
});

test("respects reduced motion for controls and map camera changes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    let library: unknown;
    Object.defineProperty(window, "maplibregl", {
      configurable: true, get: () => library,
      set(value) {
        library = { ...value, Map: new Proxy(value.Map, {
          construct(Target, args) {
            const map = new Target(...args);
            if (args[0].container === "map") (window as any).__a11yMap = map;
            return map;
          },
        }) };
      },
    });
  });
  await openPlayground(page);
  const durations = await page.locator("#patColorHex").evaluate((element) => ({
    transition: getComputedStyle(element).transitionDuration,
    animation: getComputedStyle(element).animationName,
  }));
  expect(durations).toEqual({ transition: "0s", animation: "none" });
  const moves = await page.evaluate(() => {
    const map = (window as any).__a11yMap;
    const durations: number[] = [];
    for (const method of ["zoomIn", "easeTo", "fitBounds"]) {
      const original = map[method].bind(map);
      map[method] = (...args: any[]) => {
        durations.push(args[method === "fitBounds" ? 1 : 0]?.duration);
        return original(...args);
      };
    }
    (window as any).__cameraDurations = durations;
    return Boolean(map);
  });
  expect(moves).toBe(true);
  await page.locator("#zoomInBtn").click();
  await page.locator("#locateBtn").click();
  await page.getByRole("button", { name: "Categorized", exact: true }).click();
  const camera = await page.evaluate(() => ({
    durations: (window as any).__cameraDurations, easing: (window as any).__a11yMap.isMoving(),
  }));
  expect(camera.durations.length).toBeGreaterThanOrEqual(3);
  expect(camera.durations.every((duration: number) => duration === 0)).toBe(true);
  expect(camera.easing).toBe(false);
});

test("keeps dynamic motif choices and file imports usable from the keyboard", async ({ page }) => {
  await openPlayground(page);
  await tabTo(page, "#svgModePill");
  await page.keyboard.press("Enter");
  await tabTo(page, "#motifFamilySelect");
  await pressTab(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('#motifGrid [aria-pressed="true"]')).toBeFocused();
  await page.locator("#motifFamilySelect").selectOption("custom");
  await tabTo(page, "#chooseSvgFile");
  const svgChooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await svgChooser).setFiles({ name: "keyboard.svg", mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M4 28 16 4 28 28Z"/></svg>') });
  await expect(page.locator("#svgFillCustomFileName")).toHaveText("keyboard.svg");
  await expect(page.locator("#chooseSvgFile")).toBeFocused();
  await tabTo(page, "#svgFillCustomApply");
  await page.keyboard.press("Enter");
  await expect(page.locator("#svgFillCustomApply")).toBeFocused();
  await tabTo(page, "#importVectorRail");
  const dataChooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await dataChooser).setFiles(fileURLToPath(new URL("./fixtures/two-polygons.geojson", import.meta.url)));
  await expect(page.locator("#polygonCount")).toHaveText("2 polygons");
  await expect(page.locator("#importVectorRail")).toBeFocused();
  await expect(page.locator("#vectorImportProgress")).toBeHidden();
});

test("maintains text and control contrast budgets on the editor surfaces", async ({ page }) => {
  await openPlayground(page);
  const ratios = await page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement);
    const luminance = (variable: string) => {
      const hex = styles.getPropertyValue(variable).trim().slice(1);
      const rgb = [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
        .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    return ["--surface", "--surface-soft", "--panel"].map((surface) => {
      const contrast = (foreground: string) => (luminance(surface) + 0.05) / (luminance(foreground) + 0.05);
      return { text: contrast("--ink-soft"), control: contrast("--line-strong"), focus: contrast("--accent") };
    });
  });
  for (const ratio of ratios) {
    expect(ratio.text).toBeGreaterThanOrEqual(4.5);
    expect(ratio.control).toBeGreaterThanOrEqual(3);
    expect(ratio.focus).toBeGreaterThanOrEqual(3);
  }
});
