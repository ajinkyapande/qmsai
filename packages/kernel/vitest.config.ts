import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // Database tests share one test database; run files one after another.
    fileParallelism: false,
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // KER-REQ-002 / CLAUDE.md: 100% coverage gate.
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
