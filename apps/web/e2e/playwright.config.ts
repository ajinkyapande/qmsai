import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests drive the real UI in Chrome against the LOCAL demo (seeded by `pnpm e2e`, which reseeds first).
 * One worker and no parallelism: the tests share one database and some flows continue across roles.
 */
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    channel: "chrome",
    headless: true,
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  outputDir: "../.e2e-results.local",
});
