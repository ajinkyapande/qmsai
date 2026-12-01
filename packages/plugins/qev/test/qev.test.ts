import { describe, expect, it } from "vitest";
import { actOnCapa, addCapaAction, completeCapaAction, getCapa, listCapas, raiseCapa, setRootCause, type CapaAction } from "../src/capa";
import { qevManifest, QEV_CAPA_WORKFLOW, QEV_NC_WORKFLOW } from "../src/index";
import { actOnNc, getNc, listNcs, raiseNc, recordReworkVerification, type NcActionInput } from "../src/nc";
import { defineSeverity, installQev } from "../src/setup";
import { listMyQualityTasks, qualityHistory } from "../src/tasks";
import { adminPool, appPool, as, setupTenant, signature, verifier, type QevSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const nc = { description: "Seal width below spec", stage: "in_process" as const, product: "Pouch 100x200", lotRef: "L2612", quantity: "500 pcs", department: "Production", severityCode: "MINOR" };
const ncAct = (s: QevSetup, userId: string, ncId: string, input: NcActionInput, withSig = true) =>
  as(app, s, userId, (c) => actOnNc(c, { gates: s.gates, verifier }, { ncId, ...input, ...(withSig ? { signature } : {}) }));
const capaAct = (s: QevSetup, userId: string, capaId: string, action: CapaAction, extra: { reason?: string; checkDue?: string; note?: string; sig?: boolean } = {}) =>
  as(app, s, userId, (c) =>
    actOnCapa(c, { gates: s.gates, verifier }, { capaId, action, ...(extra.sig === false ? {} : { signature }), ...(extra.reason ? { reason: extra.reason } : {}), ...(extra.checkDue ? { checkDue: extra.checkDue } : {}), ...(extra.note ? { note: extra.note } : {}) }),
  );

describe('@req("QEV-REQ-001") setup', () => {
  it("installs with numbering schemes and severities, validated and audited", async () => {
    const s = await setupTenant(app, admin, { install: false });
    await expect(as(app, s, s.admin, (c) => installQev(c, { ncScheme: "nope", capaScheme: "capa", effectivenessDelayDays: null }))).rejects.toThrow(/unknown numbering scheme/);
    await expect(as(app, s, s.qa, (c) => installQev(c, { ncScheme: "ncr", capaScheme: "capa", effectivenessDelayDays: null }))).rejects.toThrow(/qev.admin/);
    await expect(as(app, s, s.operator, (c) => raiseNc(c, nc))).rejects.toThrow(/not installed/);
    await as(app, s, s.admin, (c) => installQev(c, { ncScheme: "ncr", capaScheme: "capa", effectivenessDelayDays: 90 }));
    await expect(as(app, s, s.admin, (c) => defineSeverity(c, { code: "minor", name: "x", dispositionPermission: "p", capaRequired: false }))).rejects.toThrow(/upper-case/);
    expect(qevManifest.workflows).toEqual([QEV_NC_WORKFLOW.key, QEV_CAPA_WORKFLOW.key, "qev.audit"]);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'qev.%'`, [s.tenantId]);
    expect(audit.rows.map((r) => r.action)).toEqual(["qev.configured"]);
  });
});

describe('@req("QEV-REQ-002") @req("QEV-REQ-003") @req("QEV-REQ-004") @req("QEV-REQ-005") nonconformance', () => {
  it("runs raise → evaluate → disposition → close with signatures and the 8.3 rules", async () => {
    const s = await setupTenant(app, admin);
    const r = await as(app, s, s.operator, (c) => raiseNc(c, nc));
    expect(r.number).toBe("NCR-001");
    await expect(as(app, s, s.owner, (c) => raiseNc(c, nc))).rejects.toThrow(/qev.nc.raise/);
    await expect(as(app, s, undefined, (c) => raiseNc(c, nc))).rejects.toThrow(/no signed-in user/);
    await expect(as(app, s, s.operator, (c) => raiseNc(c, { ...nc, severityCode: "NOPE" }))).rejects.toThrow(/unknown severity/);
    const notes = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'qev.nc_raised'`, [s.tenantId]);
    expect(notes.rows.map((n) => n.user_id)).toEqual([s.qa]);
    expect(await ncAct(s, s.qa, r.ncId, { action: "evaluate", investigationNeeded: false })).toMatchObject({ ok: false, message: /justify/ });
    expect(await ncAct(s, s.operator, r.ncId, { action: "evaluate", investigationNeeded: true })).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await ncAct(s, s.qa, r.ncId, { action: "evaluate", investigationNeeded: false, investigationNote: "Known cause: worn sealing jaw", externalParty: "none" })).toEqual({ ok: true, status: "evaluated" });
    expect(await ncAct(s, s.qa, r.ncId, { action: "disposition", disposition: "use_as_is", justification: "within customer tolerance" })).toMatchObject({ ok: false, message: /regulatory/ });
    expect(await ncAct(s, s.qa, r.ncId, { action: "disposition", disposition: "rework" })).toMatchObject({ ok: false, message: /approved procedure/ });
    expect(await ncAct(s, s.qa, r.ncId, { action: "disposition", disposition: "rework", reworkProcedure: "RGI-SOP-PRD-010" })).toEqual({ ok: true, status: "dispositioned" });
    expect(await ncAct(s, s.qa, r.ncId, { action: "close" })).toMatchObject({ ok: false, code: "gate_failed", message: "the rework has not passed re-verification" });
    await expect(as(app, s, s.qa, (c) => recordReworkVerification(c, { ncId: r.ncId, result: " ", passed: true }))).rejects.toThrow(/describe/);
    await as(app, s, s.qa, (c) => recordReworkVerification(c, { ncId: r.ncId, result: "Re-sealed; peel test 2.1 N/15mm", passed: true }));
    expect(await ncAct(s, s.qa, r.ncId, { action: "close" })).toEqual({ ok: true, status: "closed" });
    await expect(as(app, s, s.qa, (c) => recordReworkVerification(c, { ncId: r.ncId, result: "x", passed: true }))).rejects.toThrow(/only a nonconformance dispositioned for rework/);
    await expect(admin.query(`UPDATE qev.nc SET product = 'x' WHERE id = $1`, [r.ncId])).rejects.toThrow(/closed record cannot be changed/);
    const view = await as(app, s, s.outsider, (c) => getNc(c, r.ncId));
    expect(view).toMatchObject({ status: "closed", disposition: "rework", reworkPassed: true, investigationNeeded: false, externalParty: "none" });
    expect(view.closedAt).toBeInstanceOf(Date);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'qev.%'`, [s.tenantId]);
    expect(events.rows.map((e) => e.type)).toEqual(["qev.nc.closed"]);
    const sigs = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2 ORDER BY signed_at`, [s.tenantId, r.ncId]);
    expect(sigs.rows.map((x) => x.meaning)).toEqual(["Nonconformance evaluated", "Disposition approved", "Nonconformance closed"]);
    await expect(as(app, s, s.outsider, (c) => getNc(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown nonconformance/);
  });

  it("needs the post-delivery assessment, the severity's approver and a CAPA when mandatory", async () => {
    const s = await setupTenant(app, admin);
    const r = await as(app, s, s.qa, (c) => raiseNc(c, { description: "Complaint: torn pouch", stage: "post_delivery", product: "Pouch", severityCode: "CRITICAL" }));
    expect(await ncAct(s, s.qa, r.ncId, { action: "evaluate", investigationNeeded: true })).toMatchObject({ ok: false, message: /post-delivery/ });
    expect(await ncAct(s, s.qa, r.ncId, { action: "evaluate", investigationNeeded: true, customerNotification: "Customer informed", fieldAction: "Not needed: single lot, used" })).toMatchObject({ ok: true });
    expect(await ncAct(s, s.qa, r.ncId, { action: "disposition", disposition: "reject" })).toMatchObject({ ok: false, code: "permission_denied", message: /qev.nc.disposition.critical/ });
    expect(await ncAct(s, s.head, r.ncId, { action: "disposition", disposition: "use_as_is", justification: "Customer accepts", regulatoryConfirmed: true })).toEqual({ ok: true, status: "dispositioned" });
    expect(await ncAct(s, s.qa, r.ncId, { action: "close" })).toMatchObject({ ok: false, message: /needs a CAPA/ });
    await expect(as(app, s, s.qa, (c) => raiseCapa(c, { kind: "corrective", sourceType: "other", ncId: r.ncId, problem: "x", ownerUserId: s.owner }))).rejects.toThrow(/source type nc/);
    const capa = await as(app, s, s.qa, (c) => raiseCapa(c, { kind: "corrective", sourceType: "nc", ncId: r.ncId, problem: "Torn pouches in the field", severityCode: "CRITICAL", ownerUserId: s.owner }));
    expect((await as(app, s, s.qa, (c) => getCapa(c, capa.capaId))).sourceRef).toBe(r.number);
    expect((await as(app, s, s.qa, (c) => getNc(c, r.ncId))).capas.map((x) => x.number)).toEqual([capa.number]);
    expect(await ncAct(s, s.qa, r.ncId, { action: "close" })).toEqual({ ok: true, status: "closed" });
    // Cancel with a reason; unknown NCR in the gate.
    const other = await as(app, s, s.operator, (c) => raiseNc(c, nc));
    expect(await ncAct(s, s.qa, other.ncId, { action: "cancel", reason: "Duplicate" }, false)).toEqual({ ok: true, status: "cancelled" });
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "qev.nc.closure", { ncId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("fail");
    expect((await as(app, s, s.outsider, (c) => listNcs(c))).map((n) => [n.number, n.status])).toEqual([[other.number, "cancelled"], [r.number, "closed"]]);
  });
});

describe('@req("QEV-REQ-006") @req("QEV-REQ-007") @req("QEV-REQ-008") @req("QEV-REQ-009") CAPA', () => {
  it("needs RCA and actions, approval, done actions, the check date, effectiveness and a signed closure", async () => {
    const s = await setupTenant(app, admin, { delayDays: 0 });
    const { capaId, number } = await as(app, s, s.qa, (c) => raiseCapa(c, { kind: "corrective", sourceType: "audit", sourceRef: "IA-2026-03", problem: "Training records incomplete", department: "HR", ownerUserId: s.owner }));
    expect(number).toBe("CAPA-001");
    await expect(as(app, s, s.qa, (c) => raiseCapa(c, { kind: "corrective", sourceType: "other", problem: "x", ownerUserId: "00000000-0000-0000-0000-000000000000" }))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.qa, (c) => raiseCapa(c, { kind: "corrective", sourceType: "other", problem: "x", severityCode: "NOPE", ownerUserId: s.owner }))).rejects.toThrow(/unknown severity/);
    await expect(as(app, s, s.owner, (c) => raiseCapa(c, { kind: "corrective", sourceType: "other", problem: "x", ownerUserId: s.owner }))).rejects.toThrow(/qev.capa.raise/);
    expect(await capaAct(s, s.owner, capaId, "submit_plan")).toMatchObject({ ok: false, message: "record the root-cause analysis first" });
    await expect(as(app, s, s.owner, (c) => setRootCause(c, { capaId, method: "5_why", rootCause: " " }))).rejects.toThrow(/describe/);
    await as(app, s, s.owner, (c) => setRootCause(c, { capaId, method: "5_why", rootCause: "No reminder for overdue training" }));
    expect(await capaAct(s, s.owner, capaId, "submit_plan")).toMatchObject({ ok: false, message: "plan at least one action" });
    await expect(as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: " ", ownerUserId: s.owner, dueDate: "2027-01-31" }))).rejects.toThrow(/describe/);
    await expect(as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: "x", ownerUserId: "00000000-0000-0000-0000-000000000000", dueDate: "2027-01-31" }))).rejects.toThrow(/active user/);
    const a1 = await as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: "Enable training reminders", ownerUserId: s.owner, dueDate: "2020-01-31" }));
    expect(await capaAct(s, s.owner, capaId, "submit_plan", { sig: false })).toEqual({ ok: true, status: "plan_review" });
    await expect(as(app, s, s.owner, (c) => setRootCause(c, { capaId, method: "other", rootCause: "x" }))).rejects.toThrow(/only during investigation/);
    await expect(as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: "x", ownerUserId: s.owner, dueDate: "2027-01-31" }))).rejects.toThrow(/investigation or implementation/);
    expect(await capaAct(s, s.qa, capaId, "return_plan", { reason: "Add a check of existing records", sig: false })).toEqual({ ok: true, status: "investigation" });
    await capaAct(s, s.owner, capaId, "submit_plan", { sig: false });
    expect(await capaAct(s, s.qa, capaId, "approve_plan")).toEqual({ ok: true, status: "implementation" });
    const a2 = await as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: "Check all 2026 records", ownerUserId: s.qa, dueDate: "2027-02-28" }));
    expect((await as(app, s, s.outsider, (c) => listCapas(c)))[0]).toMatchObject({ overdue: true }); // a1 is past due
    expect(await capaAct(s, s.owner, capaId, "complete", { sig: false })).toMatchObject({ ok: false, message: "2 action(s) still open" });
    await expect(as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: a2, evidence: "x" }))).rejects.toThrow(/only the action owner or QA/);
    await expect(as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: a1, evidence: " " }))).rejects.toThrow(/evidence/);
    await as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: a1, evidence: "Reminders configured" }));
    await expect(as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: a1, evidence: "again" }))).rejects.toThrow(/already done/);
    await as(app, s, s.qa, (c) => completeCapaAction(c, { actionId: a2, evidence: "All complete" }));
    await expect(as(app, s, undefined, (c) => completeCapaAction(c, { actionId: a2, evidence: "x" }))).rejects.toThrow(/no signed-in user/);
    await expect(as(app, s, s.qa, (c) => completeCapaAction(c, { actionId: "00000000-0000-0000-0000-000000000000", evidence: "x" }))).rejects.toThrow(/unknown action/);
    expect(await capaAct(s, s.owner, capaId, "complete", { sig: false })).toEqual({ ok: true, status: "effectiveness" });
    expect((await as(app, s, s.qa, (c) => getCapa(c, capaId))).checkDue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await capaAct(s, s.qa, capaId, "not_effective")).toMatchObject({ ok: false });
    // Not effective re-opens and tells the owner; then effective → closure.
    expect(await capaAct(s, s.qa, capaId, "not_effective", { reason: "Two overdue records found in March" })).toEqual({ ok: true, status: "investigation" });
    const reopened = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'qev.capa_reopened'`, [s.tenantId]);
    expect(reopened.rows.map((r) => r.user_id)).toEqual([s.owner]);
    await capaAct(s, s.owner, capaId, "submit_plan", { sig: false });
    await capaAct(s, s.qa, capaId, "approve_plan");
    await capaAct(s, s.owner, capaId, "complete", { sig: false });
    expect(await capaAct(s, s.qa, capaId, "effective")).toMatchObject({ ok: false, message: /evidence of effectiveness/ });
    expect(await capaAct(s, s.qa, capaId, "effective", { note: "No overdue training for 3 months" })).toEqual({ ok: true, status: "closure_review" });
    expect(await capaAct(s, s.qa, capaId, "close")).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await capaAct(s, s.head, capaId, "close")).toEqual({ ok: true, status: "closed" });
    const c = await as(app, s, s.outsider, (cl) => getCapa(cl, capaId));
    expect(c).toMatchObject({ status: "closed", effectivenessNote: "No overdue training for 3 months", rcaMethod: "5_why" });
    await expect(admin.query(`UPDATE qev.capa_action SET description = 'x' WHERE capa_id = $1`, [capaId])).rejects.toThrow(/closed record/);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type = 'qev.capa.closed'`, [s.tenantId]);
    expect(events.rowCount).toBe(1);
    const due = await admin.query(`SELECT kind, status FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'qev.effectiveness_check' ORDER BY created_at`, [s.tenantId]);
    expect(due.rows.map((d) => d.status)).toEqual(["done", "done"]);
    const history = await as(app, s, s.outsider, (cl) => qualityHistory(cl, capaId));
    expect(history.map((h) => h.action)).toEqual(expect.arrayContaining(["qev.capa.raised", "qev.capa.root_cause", "qev.capa.action_done"]));
    await expect(as(app, s, s.outsider, (cl) => getCapa(cl, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown CAPA/);
  });

  it("asks for the check date without a delay, refuses an early check, cancels, and lists tasks", async () => {
    const s = await setupTenant(app, admin);
    const { capaId } = await as(app, s, s.qa, (c) => raiseCapa(c, { kind: "preventive", sourceType: "data_analysis", problem: "Rising seal rejects", ownerUserId: s.owner }));
    const tasks = (userId: string) => as(app, s, userId, (c) => listMyQualityTasks(c, userId));
    expect((await tasks(s.owner)).map((t) => t.task)).toEqual(["investigate"]);
    await as(app, s, s.owner, (c) => setRootCause(c, { capaId, method: "fishbone", rootCause: "Jaw wear not monitored" }));
    const act1 = await as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: "Add jaw wear check", ownerUserId: s.owner, dueDate: "2027-01-31" }));
    await expect(as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: act1, evidence: "early" }))).rejects.toThrow(/during implementation/);
    await capaAct(s, s.owner, capaId, "submit_plan", { sig: false });
    expect((await tasks(s.qa)).map((t) => t.task)).toEqual(["review_plan"]);
    await capaAct(s, s.qa, capaId, "approve_plan");
    expect((await tasks(s.owner)).map((t) => [t.task, t.detail])).toEqual([["do_action", "Add jaw wear check"]]);
    await as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: act1, evidence: "Check added" }));
    expect(await capaAct(s, s.owner, capaId, "complete", { sig: false })).toMatchObject({ ok: false, message: /set the date/ });
    expect(await capaAct(s, s.owner, capaId, "complete", { sig: false, checkDue: "2999-01-01" })).toEqual({ ok: true, status: "effectiveness" });
    expect(await capaAct(s, s.qa, capaId, "effective", { note: "x" })).toMatchObject({ ok: false, message: "the effectiveness check is due on 2999-01-01" });
    expect(await tasks(s.qa)).toEqual([]);
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "qev.capa.check_due", { capaId: "00000000-0000-0000-0000-000000000000" }))).checks[0]?.reason).toMatch(/unknown date/);
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "qev.capa.plan", { capaId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("fail");
    const second = await as(app, s, s.qa, (c) => raiseCapa(c, { kind: "corrective", sourceType: "other", problem: "Duplicate", ownerUserId: s.owner }));
    expect(await capaAct(s, s.qa, second.capaId, "cancel", { reason: "Duplicate of CAPA-001", sig: false })).toEqual({ ok: true, status: "cancelled" });
    // NC tasks by permission and severity.
    const minor = await as(app, s, s.operator, (c) => raiseNc(c, nc));
    const critical = await as(app, s, s.operator, (c) => raiseNc(c, { ...nc, severityCode: "CRITICAL" }));
    expect((await tasks(s.qa)).filter((t) => t.kind === "nc").map((t) => t.task)).toEqual(["evaluate", "evaluate"]);
    await ncAct(s, s.qa, minor.ncId, { action: "evaluate", investigationNeeded: true });
    await ncAct(s, s.qa, critical.ncId, { action: "evaluate", investigationNeeded: true });
    expect((await tasks(s.qa)).filter((t) => t.kind === "nc").map((t) => [t.number, t.task])).toEqual([[minor.number, "disposition"]]);
    expect((await tasks(s.head)).filter((t) => t.kind === "nc").map((t) => t.number)).toEqual([minor.number, critical.number]);
    await ncAct(s, s.qa, minor.ncId, { action: "disposition", disposition: "reject" });
    expect((await tasks(s.qa)).filter((t) => t.kind === "nc").map((t) => t.task)).toEqual(["close"]);
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listCapas(c))).toEqual([]);
    await expect(as(app, other, other.qa, (c) => getNc(c, minor.ncId))).rejects.toThrow(/unknown nonconformance/);
  });
});
