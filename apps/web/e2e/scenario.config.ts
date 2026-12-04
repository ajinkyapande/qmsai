import { defineConfig } from "@playwright/test";

/**
 * The realistic scenario (realistic.scenario.ts): a small company doing real work through the screens, one person per
 * job, with meaningful data in every module. It runs against a CLEAN company (one administrator, see
 * `pnpm reset:data`), locally or on the live demo:
 *   BASE_URL=https://... CREDENTIALS_FILE=.demo-credentials.vercel.local npx playwright test -c e2e/scenario.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.scenario\.ts$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", channel: "chrome", headless: true, viewport: { width: 1280, height: 900 }, trace: "retain-on-failure", screenshot: "only-on-failure" },
  outputDir: "../.e2e-results.local",
});
