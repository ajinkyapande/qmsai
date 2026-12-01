import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // CLAUDE.md: 100% coverage gate.
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
