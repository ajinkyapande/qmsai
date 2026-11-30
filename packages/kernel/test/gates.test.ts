import { describe, expect, it } from "vitest";
import { GateRegistry, setGateAbsentMode } from "../src/gates/registry";
import { setPluginEnabled } from "../src/plugins/enablement";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

const pass = (id: string, plugin = "kernel") => ({ id, plugin, check: async () => ({ outcome: "pass" as const }) });
const fail = (id: string, reason: string, plugin = "kernel") => ({
  id,
  plugin,
  check: async () => ({ outcome: "fail" as const, reason }),
});

describe('@req("KER-REQ-130") gate aggregation', () => {
  it("passes when all checks pass, fails when any fails, passes with no checks", async () => {
    const tenantId = await createTenant(admin);
    const gates = new GateRegistry();
    gates.register("batch.start", pass("kernel.material"));
    gates.register("batch.start", fail("kernel.equipment", "balance B-12 out of calibration"));
    gates.register("doc.effective", pass("kernel.ok"));
    const [start, effective, none] = await withTenant(app, { tenantId }, async (c) => [
      await gates.evaluate(c, "batch.start", { lotId: "L1" }),
      await gates.evaluate(c, "doc.effective", {}),
      await gates.evaluate(c, "no.such.gate", {}),
    ]);
    expect(start).toMatchObject({
      gate: "batch.start",
      outcome: "fail",
      checks: [
        { provider: "kernel.material", outcome: "pass", reason: null },
        { provider: "kernel.equipment", outcome: "fail", reason: "balance B-12 out of calibration" },
      ],
    });
    expect(effective.outcome).toBe("pass");
    expect(none).toMatchObject({ outcome: "pass", checks: [] });
  });

  it("refuses to register the same provider twice for a gate", () => {
    const gates = new GateRegistry();
    gates.register("g", pass("p"));
    expect(() => gates.register("g", pass("p"))).toThrow(/already registered/);
  });
});

describe('@req("KER-REQ-131") behaviour when the providing plugin is not enabled', () => {
  it("applies enforce, record_only (default) and off per tenant", async () => {
    const tenantId = await createTenant(admin);
    const gates = new GateRegistry();
    gates.register("batch.start", pass("peo.trained", "peo"));
    gates.register("batch.start", pass("eqp.calibrated", "eqp"));
    gates.register("batch.start", pass("val.validated", "val"));
    const result = await withTenant(app, { tenantId }, async (c) => {
      await setGateAbsentMode(c, { gate: "batch.start", provider: "peo.trained", mode: "enforce" });
      await setGateAbsentMode(c, { gate: "batch.start", provider: "val.validated", mode: "off" });
      return gates.evaluate(c, "batch.start", {});
    });
    expect(result).toMatchObject({
      outcome: "fail",
      checks: [
        { provider: "peo.trained", outcome: "fail", reason: "plugin peo is not enabled: cannot verify" },
        { provider: "eqp.calibrated", outcome: "not_evaluated", reason: "plugin eqp is not enabled" },
      ],
    });
  });

  it("evaluates the check once the plugin is enabled", async () => {
    const tenantId = await createTenant(admin);
    const gates = new GateRegistry();
    gates.register("doc.revision.make_effective", fail("peo.trained", "2 users untrained", "peo"));
    const result = await withTenant(app, { tenantId }, async (c) => {
      await setPluginEnabled(c, { plugin: "peo", enabled: true });
      return gates.evaluate(c, "doc.revision.make_effective", {});
    });
    expect(result).toMatchObject({ outcome: "fail", checks: [{ provider: "peo.trained", outcome: "fail" }] });
  });

  it("treats a disabled plugin like a missing one, and keeps settings per tenant", async () => {
    const [a, b] = [await createTenant(admin), await createTenant(admin)];
    const gates = new GateRegistry();
    gates.register("g", pass("peo.trained", "peo"));
    await withTenant(app, { tenantId: a }, async (c) => {
      await setPluginEnabled(c, { plugin: "peo", enabled: true });
      await setPluginEnabled(c, { plugin: "peo", enabled: false });
      await setGateAbsentMode(c, { gate: "g", provider: "peo.trained", mode: "enforce" });
    });
    const [ra, rb] = await Promise.all([
      withTenant(app, { tenantId: a }, (c) => gates.evaluate(c, "g", {})),
      withTenant(app, { tenantId: b }, (c) => gates.evaluate(c, "g", {})),
    ]);
    expect(ra.outcome).toBe("fail");
    expect(rb).toMatchObject({ outcome: "pass", checks: [{ outcome: "not_evaluated" }] });
  });
});

describe('@req("KER-REQ-132") mandatory and kernel checks', () => {
  it("always evaluates mandatory checks, even if their plugin is not enabled", async () => {
    const tenantId = await createTenant(admin);
    const gates = new GateRegistry();
    gates.register("audit.assign_auditor", { ...fail("qev.independence", "auditor is from the audited area", "qev"), mandatory: true });
    const result = await withTenant(app, { tenantId }, (c) => gates.evaluate(c, "audit.assign_auditor", {}));
    expect(result).toMatchObject({ outcome: "fail", checks: [{ outcome: "fail", reason: "auditor is from the audited area" }] });
  });
});

describe('@req("KER-REQ-133") errors fail closed', () => {
  it("counts a throwing check as failed", async () => {
    const tenantId = await createTenant(admin);
    const gates = new GateRegistry();
    gates.register("g", { id: "kernel.broken", plugin: "kernel", check: async () => Promise.reject(new Error("db timeout")) });
    const result = await withTenant(app, { tenantId }, (c) => gates.evaluate(c, "g", {}));
    expect(result).toMatchObject({ outcome: "fail", checks: [{ outcome: "fail", reason: "check error: db timeout" }] });
  });
});

describe('@req("KER-REQ-134") evaluations are recorded', () => {
  it("stores gate, context, outcome, checks, actor and time", async () => {
    const tenantId = await createTenant(admin);
    const userId = "11111111-1111-4111-8111-111111111111";
    const gates = new GateRegistry();
    gates.register("batch.start", fail("kernel.material", "lot L1 in quarantine"));
    const result = await withTenant(app, { tenantId, userId }, (c) => gates.evaluate(c, "batch.start", { lotId: "L1" }));
    const { rows } = await admin.query(`SELECT * FROM kernel.gate_evaluation WHERE id = $1`, [result.evaluationId]);
    expect(rows[0]).toMatchObject({
      tenant_id: tenantId,
      gate: "batch.start",
      context: { lotId: "L1" },
      outcome: "fail",
      checks: [{ provider: "kernel.material", outcome: "fail", reason: "lot L1 in quarantine" }],
      actor_user_id: userId,
    });
    expect(rows[0].evaluated_at).toBeInstanceOf(Date);
  });
});
