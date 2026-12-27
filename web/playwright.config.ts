/**
 * End-to-end tests against a running TransitIQ (Phase 12): the local Docker stack by default,
 * or the deployed site with E2E_BASE_URL. Live data changes, so tests check structure and
 * behaviour, not particular trains.
 *
 *   npx playwright install chromium                     (once)
 *   npm run e2e                                         (http://localhost:3000)
 *   $env:E2E_BASE_URL="https://<app>.vercel.app"; npm run e2e
 *
 * Optional: E2E_DEMO_PASSWORD (sign-in and My trips tests), E2E_ASK=1 (asks Gemini one
 * question, using one of the day's free questions).
 */
import { defineConfig, devices } from "@playwright/test";

const slow = !!process.env.E2E_BASE_URL && !process.env.E2E_BASE_URL.includes("localhost");

export default defineConfig({
  testDir: "./e2e",
  timeout: slow ? 120_000 : 60_000, // the free API host is slow and may be waking up
  expect: { timeout: slow ? 60_000 : 20_000 },
  retries: process.env.CI ? 1 : 0,
  workers: slow ? 1 : 2,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /smoke|plan/ },
  ],
});
