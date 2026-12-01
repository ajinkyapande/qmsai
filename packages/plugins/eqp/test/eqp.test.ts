import { describe, expect, it } from "vitest";
import {
  actOnEquipment,
  assessImpact,
  equipmentHistory,
  equipmentStatus,
  getEquipment,
  installEqp,
  listEquipment,
  openOverdueAssessment,
  recordCalibration,
  recordMaintenance,
  registerEquipment,
  updateSchedule,
  type EquipmentFields,
} from "../src/equipment";
import { eqpManifest, EQP_EQUIPMENT_WORKFLOW } from "../src/index";
import { adminPool, appPool, as, secret, setupTenant, verifier, type EqpSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const gauge = (s: EqpSetup, extra: Partial<EquipmentFields> = {}): EquipmentFields => ({
  name: "Seal strength tester",
  kind: "measuring",
  location: "QC lab",
  manufacturer: "Acme",
  model: "ST-200",
  serial: "S123",
  responsibleUserId: s.metrology,
  range: "0–50 N",
  accuracy: "±0.5 N",
  traceability: "NABL-accredited reference load cell",
  calibrationMonths: 12,
  calibrationDue: "2027-01-31",
  ...extra,
});
const deps = (s: EqpSetup) => ({ gates: s.gates, verifier });
const cal = (s: EqpSetup, equipmentId: string, extra: Partial<Parameters<typeof recordCalibration>[2]> = {}) =>
  as(app, s, s.metrology, (c) => recordCalibration(c, deps(s), { equipmentId, performedOn: "2026-12-01", provider: "Universal Calibration", certificateRef: "UC/2026/123", asFoundOk: true, asLeft: "Within ±0.3 N", credentials: secret, ...extra }));

describe('@req("EQP-REQ-001") @req("EQP-REQ-002") @req("EQP-REQ-003") register and schedules', () => {
  it("installs, registers equipment with due dates and reminders, and flags the register", async () => {
    const bare = await setupTenant(app, admin, { install: false });
    await expect(as(app, bare, bare.admin, (c) => installEqp(c, { scheme: "nope", reminderDays: [30] }))).rejects.toThrow(/unknown numbering scheme/);
    await expect(as(app, bare, bare.admin, (c) => installEqp(c, { scheme: "eq", reminderDays: [] }))).rejects.toThrow(/reminder day/);
    await expect(as(app, bare, bare.engineer, (c) => registerEquipment(c, gauge(bare)))).rejects.toThrow(/not installed/);
    expect(eqpManifest.workflows).toEqual([EQP_EQUIPMENT_WORKFLOW.key]);
    const s = await setupTenant(app, admin);
    const g = await as(app, s, s.engineer, (c) => registerEquipment(c, gauge(s)));
    expect(g.number).toBe("EQ-001");
    await expect(as(app, s, s.engineer, (c) => registerEquipment(c, gauge(s, { range: undefined })))).rejects.toThrow(/range and required accuracy/);
    await expect(as(app, s, s.engineer, (c) => registerEquipment(c, gauge(s, { responsibleUserId: "00000000-0000-0000-0000-000000000000" })))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.metrology, (c) => registerEquipment(c, gauge(s)))).rejects.toThrow(/eqp.equipment.manage/);
    await expect(as(app, s, undefined, (c) => registerEquipment(c, gauge(s)))).rejects.toThrow(/no signed-in user/);
    const { calibrationDue: _d, ...noFirstDue } = gauge(s, { name: "New balance" });
    const balance = await as(app, s, s.engineer, (c) => registerEquipment(c, noFirstDue));
    expect((await as(app, s, s.outsider, (c) => getEquipment(c, balance.equipmentId))).calibrationDue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // A process machine with maintenance only, first due today; a facility without schedules.
    const sealer = await as(app, s, s.engineer, (c) => registerEquipment(c, { name: "Pouch sealer", kind: "process", location: "Line 2", responsibleUserId: s.maintenance, maintenanceMonths: 3 }));
    const room = await as(app, s, s.engineer, (c) => registerEquipment(c, { name: "Cleanroom ISO 7", kind: "facility", location: "Plant", responsibleUserId: s.engineer }));
    const due = await admin.query(`SELECT kind, to_char(due_at, 'YYYY-MM-DD') AS d, reminder_days FROM kernel.due_item WHERE tenant_id = $1 AND status = 'open' ORDER BY kind, due_at DESC`, [s.tenantId]);
    expect(due.rows.map((r) => r.kind)).toEqual(["eqp.calibration_due", "eqp.calibration_due", "eqp.maintenance_due"]);
    expect(due.rows[0].d).toBe("2027-01-31");
    expect(due.rows[0].reminder_days).toEqual([30, 15, 0]);
    const list = await as(app, s, s.outsider, (c) => listEquipment(c));
    expect(list.map((e) => [e.number, e.flag])).toEqual([[g.number, "ok"], [balance.number, "due_soon"], [sealer.number, "due_soon"], [room.number, "ok"]]);
    // Schedule changes need a reason and consistent interval / date pairs.
    await expect(as(app, s, s.engineer, (c) => updateSchedule(c, { equipmentId: g.equipmentId, calibrationMonths: 6, maintenanceMonths: null, calibrationDue: null, maintenanceDue: null, reason: "x" }))).rejects.toThrow(/interval needs a next due date/);
    await expect(as(app, s, s.engineer, (c) => updateSchedule(c, { equipmentId: g.equipmentId, calibrationMonths: 6, maintenanceMonths: null, calibrationDue: "2026-06-30", maintenanceDue: null, reason: " " }))).rejects.toThrow(/reason/);
    await as(app, s, s.engineer, (c) => updateSchedule(c, { equipmentId: g.equipmentId, calibrationMonths: 6, maintenanceMonths: null, calibrationDue: "2026-06-30", maintenanceDue: null, reason: "Shorter interval after drift" }));
    expect((await as(app, s, s.outsider, (c) => listEquipment(c)))[0]?.flag).toBe("overdue");
    expect(await as(app, s, s.outsider, (c) => equipmentStatus(c, { equipmentId: g.equipmentId }))).toBe("calibration_overdue");
    expect(await as(app, s, s.outsider, (c) => equipmentStatus(c, { equipmentId: g.equipmentId, on: "2026-06-01" }))).toBe("usable");
    expect(await as(app, s, s.outsider, (c) => equipmentStatus(c, { equipmentId: room.equipmentId }))).toBe("usable");
    await as(app, s, s.engineer, (c) => updateSchedule(c, { equipmentId: room.equipmentId, calibrationMonths: null, maintenanceMonths: null, calibrationDue: null, maintenanceDue: null, reason: "None needed" }));
    await expect(as(app, s, s.outsider, (c) => getEquipment(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown equipment/);
  });
});

describe('@req("EQP-REQ-004") @req("EQP-REQ-005") @req("EQP-REQ-007") calibration and validity of previous results', () => {
  it("records signed calibrations, takes out-of-tolerance equipment out of service and needs QA's assessment to return", async () => {
    const s = await setupTenant(app, admin);
    const g = await as(app, s, s.engineer, (c) => registerEquipment(c, gauge(s)));
    expect(await cal(s, g.equipmentId, { credentials: { password: "bad" } })).toMatchObject({ ok: false, code: "signature_rejected" });
    await expect(cal(s, g.equipmentId, { certificateRef: " " })).rejects.toThrow(/certificate reference/);
    expect(await cal(s, g.equipmentId)).toMatchObject({ ok: true, nextDue: "2027-12-01", assessmentId: null });
    // Out of tolerance: out of service, assessment opened, QA told.
    const bad = await cal(s, g.equipmentId, { performedOn: "2027-06-01", asFoundOk: false, asLeft: "Adjusted to ±0.2 N", certificateRef: "UC/2027/055" });
    expect(bad).toMatchObject({ ok: true, nextDue: "2028-06-01" });
    const assessmentId = (bad as { assessmentId: string }).assessmentId;
    expect(await as(app, s, s.outsider, (c) => equipmentStatus(c, { equipmentId: g.equipmentId }))).toBe("out_of_service");
    const notes = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'eqp.impact_assessment'`, [s.tenantId]);
    expect(notes.rows.map((n) => n.user_id)).toEqual([s.qa]);
    expect(await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: g.equipmentId, action: "return", signature: { credentials: secret } }))).toMatchObject({ ok: false, message: "sign the open impact assessment first" });
    await expect(as(app, s, s.qa, (c) => openOverdueAssessment(c, { equipmentId: g.equipmentId }))).rejects.toThrow(/already open/);
    const assess = (extra: Partial<Parameters<typeof assessImpact>[2]> = {}) =>
      as(app, s, s.qa, (c) => assessImpact(c, verifier, { assessmentId, periodFrom: "2026-12-01", periodTo: "2027-06-01", affected: "Lots L2701–L2723 seal strength results", conclusion: "Retested retained samples: all pass", ncrRef: "RGI-NCR-012", credentials: secret, ...extra }));
    await expect(assess({ periodTo: "2026-01-01" })).rejects.toThrow(/ends before/);
    await expect(assess({ conclusion: " " })).rejects.toThrow(/conclusion/);
    await expect(as(app, s, s.metrology, (c) => assessImpact(c, verifier, { assessmentId, periodFrom: "2026-12-01", periodTo: "2027-06-01", affected: "x", conclusion: "x", credentials: secret }))).rejects.toThrow(/eqp.impact.assess/);
    expect(await assess({ credentials: { password: "bad" } })).toMatchObject({ ok: false });
    expect(await assess()).toEqual({ ok: true });
    await expect(assess()).rejects.toThrow(/already signed/);
    await expect(as(app, s, s.qa, (c) => assessImpact(c, verifier, { assessmentId: "00000000-0000-0000-0000-000000000000", periodFrom: "2026-12-01", periodTo: "2027-06-01", affected: "x", conclusion: "x", credentials: secret }))).rejects.toThrow(/unknown impact assessment/);
    await expect(admin.query(`UPDATE eqp.impact_assessment SET conclusion = 'x' WHERE id = $1`, [assessmentId])).rejects.toThrow(/signed impact assessment/);
    expect(await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: g.equipmentId, action: "return", signature: { credentials: secret } }))).toEqual({ ok: true, status: "in_service" });
    const e = await as(app, s, s.outsider, (c) => getEquipment(c, g.equipmentId));
    expect(e.calibrations.map((x) => [x.performedOn, x.asFoundOk])).toEqual([["2027-06-01", false], ["2026-12-01", true]]);
    expect(e.assessments[0]).toMatchObject({ trigger: "out_of_tolerance", ncrRef: "RGI-NCR-012", assessedByName: "qa" });
    await expect(admin.query(`UPDATE eqp.calibration SET provider = 'x' WHERE equipment_id = $1`, [g.equipmentId])).rejects.toThrow();
    const events = await admin.query(`SELECT payload->>'to' AS to FROM kernel.outbox WHERE tenant_id = $1 AND type = 'eqp.equipment.status_changed' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((r) => r.to)).toEqual(["out_of_service", "in_service"]);
    // An overdue instrument: QA opens an assessment; return is blocked while calibration is overdue.
    const old = await as(app, s, s.engineer, (c) => registerEquipment(c, gauge(s, { name: "Old gauge", calibrationDue: "2020-01-01" })));
    const ov = await as(app, s, s.qa, (c) => openOverdueAssessment(c, { equipmentId: old.equipmentId }));
    expect((await as(app, s, s.outsider, (c) => getEquipment(c, old.equipmentId))).assessments.map((a) => [a.assessmentId, a.trigger])).toEqual([[ov, "overdue"]]);
    expect(await as(app, s, s.qa, (c) => assessImpact(c, verifier, { assessmentId: ov, periodFrom: "2020-01-01", periodTo: "2026-12-01", affected: "None: not used since due", conclusion: "No product affected", credentials: secret }))).toEqual({ ok: true });
    expect((await as(app, s, s.outsider, (c) => getEquipment(c, old.equipmentId))).assessments[0]?.ncrRef).toBeNull();
    await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: old.equipmentId, action: "remove", reason: "Overdue" }));
    expect(await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: old.equipmentId, action: "return", signature: { credentials: secret } }))).toMatchObject({ ok: false, message: /calibration is overdue/ });
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "eqp.equipment.return", { equipmentId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("fail");
  });
});

describe('@req("EQP-REQ-006") @req("EQP-REQ-007") @req("EQP-REQ-008") maintenance, status and history', () => {
  it("records maintenance and breakdowns, retires equipment and keeps the history", async () => {
    const s = await setupTenant(app, admin);
    const m = await as(app, s, s.engineer, (c) => registerEquipment(c, { name: "Pouch sealer", kind: "process", location: "Line 2", responsibleUserId: s.maintenance, maintenanceMonths: 3, maintenanceDue: "2026-12-31" }));
    const pm = (extra: Partial<Parameters<typeof recordMaintenance>[2]> = {}) =>
      as(app, s, s.maintenance, (c) => recordMaintenance(c, deps(s), { equipmentId: m.equipmentId, kind: "preventive", performedOn: "2026-12-20", description: "Monthly PM checklist done", ...extra }));
    await expect(pm({ description: " " })).rejects.toThrow(/describe/);
    await expect(as(app, s, s.engineer, (c) => recordMaintenance(c, deps(s), { equipmentId: m.equipmentId, kind: "preventive", performedOn: "2026-12-20", description: "x" }))).rejects.toThrow(/eqp.maintain/);
    expect(await pm()).toEqual({ nextDue: "2027-03-20" });
    await expect(pm({ kind: "breakdown", description: "Heater failed" })).rejects.toThrow(/root cause and the impact/);
    await expect(pm({ kind: "breakdown", description: "Heater failed", rootCause: "Worn element" })).rejects.toThrow(/root cause and the impact/);
    expect(await pm({ kind: "breakdown", description: "Heater failed", rootCause: "Worn element", productImpact: "Lot L2715 on hold, seal tests ordered" })).toEqual({ nextDue: "2027-03-20" });
    expect(await as(app, s, s.outsider, (c) => equipmentStatus(c, { equipmentId: m.equipmentId }))).toBe("out_of_service");
    // A second breakdown while out of service is still recorded.
    await pm({ kind: "breakdown", performedOn: "2026-12-21", description: "Controller fault", rootCause: "Power surge", productImpact: "None, machine idle" });
    expect(await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: m.equipmentId, action: "return", signature: { credentials: secret } }))).toEqual({ ok: true, status: "in_service" });
    // A machine without a maintenance interval: no next due date.
    const tool = await as(app, s, s.engineer, (c) => registerEquipment(c, { name: "Cutter", kind: "utility", location: "Store", responsibleUserId: s.maintenance }));
    expect(await as(app, s, s.maintenance, (c) => recordMaintenance(c, deps(s), { equipmentId: tool.equipmentId, kind: "preventive", performedOn: "2026-12-20", description: "Blade changed" }))).toEqual({ nextDue: null });
    // A calibration without an interval leaves no next due date.
    expect(await cal(s, tool.equipmentId)).toMatchObject({ ok: true, nextDue: null });
    expect(await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: m.equipmentId, action: "retire" }))).toMatchObject({ ok: false, code: "reason_required" });
    expect(await as(app, s, s.engineer, (c) => actOnEquipment(c, deps(s), { equipmentId: m.equipmentId, action: "retire", reason: "Replaced by new sealer" }))).toEqual({ ok: true, status: "retired" });
    expect(await as(app, s, s.outsider, (c) => equipmentStatus(c, { equipmentId: m.equipmentId }))).toBe("retired");
    await expect(pm()).rejects.toThrow(/retired equipment is not maintained/);
    await expect(cal(s, m.equipmentId)).rejects.toThrow(/retired equipment is not calibrated/);
    await expect(admin.query(`UPDATE eqp.equipment SET name = 'x' WHERE id = $1`, [m.equipmentId])).rejects.toThrow(/retired equipment/);
    const due = await admin.query(`SELECT status FROM kernel.due_item WHERE tenant_id = $1 AND record_id = $2 AND status = 'open'`, [s.tenantId, m.equipmentId]);
    expect(due.rowCount).toBe(0);
    const e = await as(app, s, s.outsider, (c) => getEquipment(c, m.equipmentId));
    expect(e.maintenance.map((x) => x.kind)).toEqual(["breakdown", "breakdown", "preventive"]);
    expect((await as(app, s, s.outsider, (c) => listEquipment(c))).find((x) => x.equipmentId === m.equipmentId)?.flag).toBe("retired");
    const history = await as(app, s, s.outsider, (c) => equipmentHistory(c, m.equipmentId));
    expect(history.map((h) => h.action)).toEqual(expect.arrayContaining(["eqp.equipment.registered", "eqp.maintenance.preventive", "eqp.maintenance.breakdown"]));
    expect((await as(app, s, s.outsider, (c) => listEquipment(c))).find((x) => x.equipmentId === tool.equipmentId)?.flag).toBe("ok");
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listEquipment(c))).toEqual([]);
    await expect(as(app, other, other.outsider, (c) => getEquipment(c, m.equipmentId))).rejects.toThrow(/unknown equipment/);
  });
});
