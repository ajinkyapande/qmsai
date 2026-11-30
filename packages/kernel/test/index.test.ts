import { describe, expect, it } from "vitest";
import * as kernel from "../src/index";

describe("kernel public API", () => {
  it("exports the foundation services", () => {
    expect(Object.keys(kernel).sort()).toEqual([
      "GENESIS_HASH",
      "appendAuditEvent",
      "findTenancyViolations",
      "loadConfig",
      "loadMigrationConfig",
      "runMigrations",
      "verifyAuditChain",
      "withTenant",
    ]);
  });
});
