import { assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { configureObjectives, defineObjective, getObjective, objectivesDashboard, rate, recordMeasurement, updateObjective, type ObjectiveFields } from "../src/objectives";
import { acknowledgePolicy, policyAcknowledgements, publishQualityPolicy, qualityPolicyVersions } from "../src/policy";
import { adminPool, appPool, as, secret, setupTenant, verifier, type MgtSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

/** Adds top management (policy) and the Management Representative (objectives) to a change-control tenant. */
async function setup() {
  const s = await setupTenant(app, admin);
  const extra = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
    await defineRole(c, { key: "top", name: "Top management", permissions: ["mgt.policy.approve"] });
    await defineRole(c, { key: "mr", name: "Management Representative", permissions: ["mgt.objective.manage"] });
    const top = await createUser(c, { email: "ceo@x.example", displayName: "ceo" });
    const mr = await createUser(c, { email: "mr@x.example", displayName: "mr" });
    await assignRole(c, { userId: top, roleKey: "top", reason: "setup" });
    await assignRole(c, { userId: mr, roleKey: "mr", reason: "setup" });
    return { top, mr };
  });
  return { ...s, ...extra };
}
type S = MgtSetup & { top: string; mr: string };

const objective = (s: S, extra: Partial<ObjectiveFields> = {}): ObjectiveFields => ({
  ref: "QO-01",
  statement: "Reduce customer complaints",
  metric: "Complaints per 10,000 units",
  unit: "per 10k",
  direction: "lower",
  target: 2,
  ownerUserId: s.production,
  department: "Production",
  period: "monthly",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  ...extra,
});

describe('@req("MGT-REQ-010") @req("MGT-REQ-011") quality policy', () => {
  it("publishes signed versions, keeps them all, and tracks who confirmed the current one", async () => {
    const s = await setup();
    expect(await as(app, s, s.qa, (c) => policyAcknowledgements(c))).toBeNull();
    expect(await as(app, s, s.top, (c) => publishQualityPolicy(c, verifier, { statement: "Quality first.", credentials: { password: "bad" } }))).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await as(app, s, s.top, (c) => publishQualityPolicy(c, verifier, { statement: "Quality first.", reviewDueDate: "2028-01-01", credentials: secret }))).toEqual({ ok: true, version: 1 });
    await as(app, s, s.qa, (c) => acknowledgePolicy(c, { version: 1 }));
    await as(app, s, s.qa, (c) => acknowledgePolicy(c, { version: 1 })); // idempotent
    expect(await as(app, s, s.top, (c) => publishQualityPolicy(c, verifier, { statement: "Safe devices, satisfied customers.", credentials: secret }))).toEqual({ ok: true, version: 2 });
    const versions = await as(app, s, s.outsider, (c) => qualityPolicyVersions(c));
    expect(versions.map((v) => [v.version, v.statement, v.reviewDueDate, v.publishedByName])).toEqual([
      [2, "Safe devices, satisfied customers.", null, "ceo"],
      [1, "Quality first.", "2028-01-01", "ceo"],
    ]);
    await expect(as(app, s, s.qa, (c) => acknowledgePolicy(c, { version: 1 }))).rejects.toThrow(/only the current policy version/);
    await as(app, s, s.production, (c) => acknowledgePolicy(c, { version: 2 }));
    const acks = await as(app, s, s.top, (c) => policyAcknowledgements(c));
    expect(acks?.version).toBe(2);
    expect(acks?.confirmed.map((a) => a.name)).toEqual(["production"]);
    expect(acks?.pending.map((a) => a.name)).toContain("qa");
    const notes = await admin.query(`SELECT count(DISTINCT user_id)::int AS n FROM kernel.notification WHERE tenant_id = $1 AND kind = 'mgt.policy_published'`, [s.tenantId]);
    expect(notes.rows[0].n).toBe(8); // every active user
    await expect(as(app, s, s.qa, (c) => publishQualityPolicy(c, verifier, { statement: "x", credentials: secret }))).rejects.toThrow(/mgt.policy.approve/);
    await expect(as(app, s, s.top, (c) => publishQualityPolicy(c, verifier, { statement: " ", credentials: secret }))).rejects.toThrow(/empty/);
    await expect(as(app, s, s.top, (c) => publishQualityPolicy(c, verifier, { statement: "x", reviewDueDate: "1/1/28", credentials: secret }))).rejects.toThrow(/YYYY-MM-DD/);
    await expect(as(app, s, undefined, (c) => acknowledgePolicy(c, { version: 2 }))).rejects.toThrow(/no signed-in user/);
    await expect(admin.query(`UPDATE mgt.policy SET statement = 'x' WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();
  });
});

describe('@req("MGT-REQ-012") @req("MGT-REQ-013") objectives and measurements', () => {
  it("defines objectives, records and corrects values, and audits changes with a reason", async () => {
    const s = await setup();
    const id = await as(app, s, s.mr, (c) => defineObjective(c, objective(s)));
    await expect(as(app, s, s.qa, (c) => defineObjective(c, objective(s, { ref: "QO-02" })))).rejects.toThrow(/mgt.objective.manage/);
    await expect(as(app, s, s.mr, (c) => defineObjective(c, objective(s, { ref: "QO-02", endDate: "2026-01-01" })))).rejects.toThrow(/end date/);
    await expect(as(app, s, s.mr, (c) => defineObjective(c, objective(s, { ref: "QO-01" })))).rejects.toThrow();
    // The owner records; others may not; corrections need a reason and keep the old value.
    expect(await as(app, s, s.production, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2027-01-01", actual: 3, comment: "two lots" }))).toBe("red");
    await expect(as(app, s, s.qa, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2027-02-01", actual: 1 }))).rejects.toThrow(/only the owner/);
    await expect(as(app, s, s.production, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2027-01-01", actual: 1.5 }))).rejects.toThrow(/reason/);
    expect(await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2027-01-01", actual: 1.5, reason: "Duplicate complaint removed" }))).toBe("green");
    await expect(as(app, s, s.production, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2026-12-01", actual: 1 }))).rejects.toThrow(/between/);
    await expect(as(app, s, s.production, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2027-02-01", actual: Number.NaN }))).rejects.toThrow(/number/);
    const o = await as(app, s, s.qa, (c) => getObjective(c, id));
    expect(o.measurements.map((m) => [m.actual, m.current, m.reason])).toEqual([[3, false, null], [1.5, true, "Duplicate complaint removed"]]);
    expect(o.latest).toMatchObject({ actual: 1.5, rating: "green", recordedByName: "mr" });
    // Changes and retirement need a reason.
    const { ref: _r, ...fields } = objective(s, { target: 1 });
    await expect(as(app, s, s.mr, (c) => updateObjective(c, { objectiveId: id, reason: " ", ...fields }))).rejects.toThrow(/reason/);
    await expect(as(app, s, s.mr, (c) => updateObjective(c, { objectiveId: id, reason: "x", ...fields, endDate: "2026-01-01" }))).rejects.toThrow(/end date/);
    await as(app, s, s.mr, (c) => updateObjective(c, { objectiveId: id, reason: "Management review 2027 tightened the target", ...fields }));
    expect((await as(app, s, s.qa, (c) => getObjective(c, id))).latest?.rating).toBe("red"); // 1.5 > new target 1
    const { department: _d, ...noDepartment } = fields;
    await as(app, s, s.mr, (c) => updateObjective(c, { objectiveId: id, reason: "Objective achieved", ...noDepartment, active: false }));
    expect((await as(app, s, s.qa, (c) => getObjective(c, id))).department).toBeNull();
    await expect(as(app, s, s.production, (c) => recordMeasurement(c, { objectiveId: id, periodStart: "2027-03-01", actual: 1 }))).rejects.toThrow(/retired/);
    await expect(as(app, s, s.mr, (c) => defineObjective(c, objective(s, { ref: "QO-03", ownerUserId: "00000000-0000-0000-0000-000000000000" })))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.qa, (c) => getObjective(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown objective/);
    const audit = await admin.query(`SELECT action, reason FROM kernel.audit_event WHERE tenant_id = $1 AND record_id = $2 ORDER BY seq`, [s.tenantId, id]);
    expect(audit.rows.map((r) => r.action)).toEqual(["mgt.objective.defined", "mgt.measurement.recorded", "mgt.measurement.corrected", "mgt.objective.updated", "mgt.objective.updated"]);
    await expect(admin.query(`DELETE FROM mgt.measurement WHERE objective_id = $1`, [id])).rejects.toThrow();
    const other = await setup();
    await expect(as(app, other, other.mr, (c) => getObjective(c, id))).rejects.toThrow(/unknown objective/);
  });
});

describe('@req("MGT-REQ-014") @req("MGT-REQ-015") rating, escalation and dashboard', () => {
  it("rates by direction and amber band", () => {
    expect(rate({ direction: "higher", target: 95 }, 95, null)).toBe("green");
    expect(rate({ direction: "higher", target: 95 }, 94, null)).toBe("red");
    expect(rate({ direction: "higher", target: 95 }, 91, 5)).toBe("amber");
    expect(rate({ direction: "higher", target: 95 }, 90, 5)).toBe("red");
    expect(rate({ direction: "lower", target: 2 }, 2.1, 10)).toBe("amber");
    expect(rate({ direction: "lower", target: 2 }, 2.3, 10)).toBe("red");
  });

  it("escalates after N red periods when configured and shows the dashboard", async () => {
    const s = await setup();
    await expect(as(app, s, s.mr, (c) => configureObjectives(c, { amberBandPercent: 5, escalateAfterRedPeriods: 2, escalateToPermission: null }))).rejects.toThrow(/both/);
    await expect(as(app, s, s.qa, (c) => configureObjectives(c, { amberBandPercent: null, escalateAfterRedPeriods: null, escalateToPermission: null }))).rejects.toThrow(/mgt.objective.manage/);
    const { department: _d, ...otdFields } = objective(s, { ref: "QO-02", statement: "On-time delivery", metric: "On-time delivery", unit: "%", direction: "higher", target: 95, ownerUserId: s.mr });
    const otd = await as(app, s, s.mr, (c) => defineObjective(c, otdFields));
    // Without settings: met = green, missed = red, nobody alerted.
    await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: otd, periodStart: "2027-01-01", actual: 80 }));
    await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: otd, periodStart: "2027-02-01", actual: 80 }));
    const red = () => admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'mgt.objective_red'`, [s.tenantId]);
    expect((await red()).rowCount).toBe(0);
    await as(app, s, s.mr, (c) => configureObjectives(c, { amberBandPercent: 5, escalateAfterRedPeriods: 2, escalateToPermission: "mgt.policy.approve" }));
    expect(await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: otd, periodStart: "2027-03-01", actual: 91 }))).toBe("amber");
    expect((await red()).rowCount).toBe(0);
    await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: otd, periodStart: "2027-04-01", actual: 70 }));
    expect((await red()).rowCount).toBe(0); // amber in between
    await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: otd, periodStart: "2027-05-01", actual: 60 }));
    expect((await red()).rows.map((r) => r.user_id)).toEqual([s.top]);
    const empty = await as(app, s, s.mr, (c) => defineObjective(c, objective(s)));
    const dash = await as(app, s, s.outsider, (c) => objectivesDashboard(c));
    expect(dash.map((d) => [d.ref, d.latest?.actual ?? null, d.latest?.rating ?? null, d.trend])).toEqual([
      ["QO-01", null, null, []],
      ["QO-02", 60, "red", ["red", "red", "amber", "red", "red"]],
    ]);
    expect(dash[0]?.objectiveId).toBe(empty);
  });
});
