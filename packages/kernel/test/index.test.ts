import { describe, expect, it } from "vitest";
import * as kernel from "../src/index";

describe("kernel public API", () => {
  it("exports the foundation services", () => {
    expect(Object.keys(kernel).sort()).toEqual([
      "GENESIS_HASH",
      "GateRegistry",
      "appendAuditEvent",
      "assignRole",
      "canonicalJson",
      "contentHash",
      "createUser",
      "defineNumberingScheme",
      "defineRole",
      "dispatchEvents",
      "findTenancyViolations",
      "getWorkflowInstance",
      "hasPermission",
      "loadConfig",
      "loadMigrationConfig",
      "nextNumber",
      "parseWorkflowDefinition",
      "publishEvent",
      "publishWorkflowDefinition",
      "removeRole",
      "runMigrations",
      "setGateAbsentMode",
      "setPluginEnabled",
      "setUserStatus",
      "signRecord",
      "startWorkflow",
      "transition",
      "verifyAuditChain",
      "verifySignatureBinding",
      "withTenant",
    ]);
  });
});
