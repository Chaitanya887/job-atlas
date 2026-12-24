import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e", fullyParallel: true, workers: 4, timeout: process.env.SITE_URL ? 60_000 : 30_000, expect: { timeout: process.env.SITE_URL ? 20_000 : 5_000 }, reporter: "line",
  use: { baseURL: process.env.SITE_URL ?? "http://localhost:4173/", screenshot: "only-on-failure" },
  webServer: process.env.SITE_URL ? undefined : { command: "npm run preview -- --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: true },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL, viewport: { width: 1440, height: 900 } } }, { name: "phone", use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL } }],
});
