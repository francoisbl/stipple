import { defineConfig, devices } from "@playwright/test";

const compatibilityOnly = process.env.E2E_SKIP_PAGES === "1";
const linuxCI = Boolean(process.env.CI) && process.platform === "linux";

export default defineConfig({
  testDir: "./test/e2e",
  outputDir: "test-results",
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  maxFailures: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 30_000,
  globalTimeout: process.env.CI ? 15 * 60_000 : undefined,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: compatibilityOnly
      ? "npm run build && node scripts/serve-e2e.mjs"
      : "npm run build:pages && node scripts/serve-e2e.mjs",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI && process.env.E2E_REUSE_SERVER !== "0",
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Firefox needs an X display for WebGL on Linux CI. The workflows provide
    // Xvfb; local macOS runs retain Playwright's ordinary headless mode.
    { name: "firefox", use: { ...devices["Desktop Firefox"], headless: !linuxCI, launchOptions: {
      firefoxUserPrefs: { "accessibility.tabfocus": 7 },
    } } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
