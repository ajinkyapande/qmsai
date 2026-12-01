import { assignRole, createUser, defineNumberingScheme, defineRole, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { actOnAudit, addChecklistItem, addFinding, answerChecklistItem, auditProgramme, getAudit, planAudit, type AuditAction } from "../src/audit";
import { actOnCapa, addCapaAction, completeCapaAction, setRootCause } from "../src/capa";
import { configureAudits } from "../src/setup";
import { listMyQualityTasks, qualityHistory } from "../src/tasks";
import { adminPool, appPool, as, setupTenant, signature, verifier } from "./helpers";

const admin = adminPool();
const app = appPool();

/** QEV tenant plus an auditor (qev.audit.perform) and the QA Head managing audits; audits numbered IA-NNN. */
async function setup(options: { configure?: boolean } = {}) {
  const s = await setupTenant(app, admin, { delayDays: 0 });
  const auditor = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
    await defineRole(c, { key: "auditor", name: "Auditor", permissions: ["qev.audit.perform"] });
    await defineRole(c, { key: "head", name: "QA Head", permissions: ["qev.nc.disposition", "qev.nc.disposition.critical", "qev.capa.close", "qev.audit.manage"] });
    await defineNumberingScheme(c, { key: "ia", pattern: "IA-{SEQ}", padding: 3 });
    const id = await createUser(c, { email: "auditor@x.example", displayName: "auditor" });
    await assignRole(c, { userId: id, roleKey: "auditor", reason: "setup" });
    await assignRole(c, { userId: s.qa, roleKey: "auditor", reason: "QA also audits other areas" });
    return id;
  });
  if (options.configure !== false) await as(app, s, s.admin, (c) => configureAudits(c, { auditScheme: "ia" }));
  return { ...s, auditor };
}
type S = Awaited<ReturnType<typeof setup>>;
const plan = (s: S, extra: Record<string, unknown> = {}) => ({
  title: "Production processes",
  kind: "planned" as const,
  scope: "Pouch making, line 2",
  clauses: ["7.5.1", "8.3"],
  plannedDate: "2026-03-15",
  auditorUserId: s.auditor,
  auditeeDepartment: "Production",
  auditeeIds: [s.owner],
  ...extra,
});
const act = (s: S, userId: string, auditId: string, action: AuditAction, extra: { reason?: string; summary?: string; sig?: boolean; password?: string } = {}) =>
  as(app, s, userId, (c) =>
    actOnAudit(c, { gates: s.gates, verifier }, { auditId, action, ...(extra.sig === false ? {} : { signature: { credentials: { password: extra.password ?? "secret" } } }), ...(extra.reason ? { reason: extra.reason } : {}), ...(extra.summary ? { summary: extra.summary } : {}) }),
  );

describe('@req("QEV-REQ-010") @req("QEV-REQ-011") audit programme and independence', () => {
  it("plans audits with a qualified, independent auditor", async () => {
    const s = await setup();
    await expect(as(app, s, s.head, (c) => planAudit(c, plan(s, { auditeeIds: [s.auditor] })))).rejects.toThrow(/cannot be an auditee/);
    await expect(as(app, s, s.head, (c) => planAudit(c, plan(s, { auditorUserId: s.owner, auditeeIds: [s.qa] })))).rejects.toThrow(/qualified auditor/);
    await expect(as(app, s, s.head, (c) => planAudit(c, plan(s, { auditeeIds: ["00000000-0000-0000-0000-000000000000"] })))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.head, (c) => planAudit(c, plan(s, { auditeeIds: [] })))).rejects.toThrow(/at least one auditee/);
    await expect(as(app, s, s.qa, (c) => planAudit(c, plan(s)))).rejects.toThrow(/qev.audit.manage/);
    const r = await as(app, s, s.head, (c) => planAudit(c, plan(s)));
    expect(r.number).toBe("IA-001");
    const note = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'qev.audit_assigned'`, [s.tenantId]);
    expect(note.rows.map((n) => n.user_id)).toEqual([s.auditor]);
    // Only the assigned auditor starts, with a signed independence declaration.
    expect(await act(s, s.qa, r.auditId, "start")).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, s.auditor, r.auditId, "start", { password: "bad" })).toMatchObject({ ok: false });
    expect(await act(s, s.auditor, r.auditId, "start")).toMatchObject({ ok: true, status: "in_progress" });
    const sig = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2`, [s.tenantId, r.auditId]);
    expect(sig.rows.map((x) => x.meaning)).toEqual(["Auditor independence declared"]);
    await expect(admin.query(`UPDATE qev.audit SET auditee_ids = ARRAY[auditor_user_id] WHERE id = $1`, [r.auditId])).rejects.toThrow();
    // Not configured: refused.
    const bare = await setup({ configure: false });
    await expect(as(app, bare, bare.head, (c) => planAudit(c, plan(bare)))).rejects.toThrow(/not configured/);
    await expect(as(app, bare, bare.admin, (c) => configureAudits(c, { auditScheme: "nope" }))).rejects.toThrow(/unknown numbering scheme/);
  });
});

describe('@req("QEV-REQ-012") @req("QEV-REQ-013") @req("QEV-REQ-014") @req("QEV-REQ-015") conduct, report and close', () => {
  it("checklist, findings, CAPAs from NCs, closure after the CAPAs, programme view", async () => {
    const s = await setup();
    const { auditId, number } = await as(app, s, s.head, (c) => planAudit(c, plan(s)));
    const item = await as(app, s, s.auditor, (c) => addChecklistItem(c, { auditId, question: "Are seal parameters recorded per lot?", reference: "RGI-SOP-PRD-004 §7.3" }));
    await expect(as(app, s, s.auditor, (c) => addChecklistItem(c, { auditId, question: " " }))).rejects.toThrow(/question/);
    await expect(as(app, s, s.qa, (c) => addChecklistItem(c, { auditId, question: "x" }))).rejects.toThrow(/only the assigned auditor/);
    await expect(as(app, s, s.auditor, (c) => answerChecklistItem(c, { itemId: item, result: "conforms", evidence: "x" }))).rejects.toThrow(/the audit is planned/);
    await act(s, s.auditor, auditId, "start");
    const item2 = await as(app, s, s.auditor, (c) => addChecklistItem(c, { auditId, question: "Is the sealer calibrated?" }));
    expect(await act(s, s.auditor, auditId, "report", { summary: "x" })).toMatchObject({ ok: false, message: /answer every checklist item/ });
    await expect(as(app, s, s.auditor, (c) => answerChecklistItem(c, { itemId: item, result: "minor_nc", evidence: " " }))).rejects.toThrow(/evidence/);
    await expect(as(app, s, s.auditor, (c) => answerChecklistItem(c, { itemId: "00000000-0000-0000-0000-000000000000", result: "conforms", evidence: "x" }))).rejects.toThrow(/unknown checklist item/);
    await as(app, s, s.auditor, (c) => answerChecklistItem(c, { itemId: item, result: "minor_nc", evidence: "Lot L2611 has no record" }));
    await as(app, s, s.auditor, (c) => answerChecklistItem(c, { itemId: item2, result: "conforms", evidence: "Certificate CAL-55 valid" }));
    await expect(as(app, s, s.auditor, (c) => addFinding(c, { auditId, grade: "minor_nc", description: " " }))).rejects.toThrow(/describe/);
    await as(app, s, s.auditor, (c) => addFinding(c, { auditId, grade: "minor_nc", description: "Seal records missing for lot L2611", reference: "7.5.1" }));
    await as(app, s, s.auditor, (c) => addFinding(c, { auditId, grade: "observation", description: "Labels could be clearer" }));
    expect(await act(s, s.auditor, auditId, "report")).toMatchObject({ ok: false, message: /summary/ });
    const reported = await act(s, s.auditor, auditId, "report", { summary: "Production largely compliant; one minor NC." });
    expect(reported).toEqual({ ok: true, status: "reported", capasRaised: ["CAPA-001"] });
    await expect(as(app, s, s.auditor, (c) => addFinding(c, { auditId, grade: "observation", description: "late" }))).rejects.toThrow(/the audit is reported/);
    const a = await as(app, s, s.outsider, (c) => getAudit(c, auditId));
    expect(a.findings.map((f) => [f.grade, f.capaNumber, f.capaStatus])).toEqual([["minor_nc", "CAPA-001", "investigation"], ["observation", null, null]]);
    expect(a.auditees.map((x) => x.name)).toEqual(["owner"]);
    const notes = await admin.query(`SELECT user_id, title FROM kernel.notification WHERE tenant_id = $1 AND kind = 'qev.audit_reported'`, [s.tenantId]);
    expect(notes.rows).toEqual([{ user_id: s.owner, title: `Audit report issued: ${number} (1 CAPA)` }]);
    const prog = () => as(app, s, s.outsider, (c) => auditProgramme(c, 2026));
    expect((await prog())[0]).toMatchObject({ status: "reported", findings: { observation: 1, minor_nc: 1, major_nc: 0 }, openCapas: 1, overdue: false });
    // Closure waits for the CAPA (follow-up verification).
    expect(await act(s, s.head, auditId, "close")).toMatchObject({ ok: false, message: "1 CAPA(s) from this audit are not closed yet" });
    expect((await as(app, s, s.head, (c) => listMyQualityTasks(c, s.head))).filter((t) => t.kind === "audit")).toEqual([]);
    const capaId = a.findings[0]?.capaId as string;
    await as(app, s, s.owner, (c) => setRootCause(c, { capaId, method: "5_why", rootCause: "Form not at the line" }));
    const act1 = await as(app, s, s.owner, (c) => addCapaAction(c, { capaId, description: "Place form at line 2", ownerUserId: s.owner, dueDate: "2027-01-31" }));
    const step = (userId: string, action: Parameters<typeof actOnCapa>[2]["action"], extra = {}) => as(app, s, userId, (c) => actOnCapa(c, { gates: s.gates, verifier }, { capaId, action, signature, ...extra }));
    await step(s.owner, "submit_plan");
    await step(s.qa, "approve_plan");
    await as(app, s, s.owner, (c) => completeCapaAction(c, { actionId: act1, evidence: "Done" }));
    await step(s.owner, "complete");
    await step(s.qa, "effective", { note: "All lots recorded since" });
    await step(s.head, "close");
    expect((await as(app, s, s.head, (c) => listMyQualityTasks(c, s.head))).filter((t) => t.kind === "audit").map((t) => t.task)).toEqual(["close_audit"]);
    expect(await act(s, s.head, auditId, "close")).toMatchObject({ ok: true, status: "closed" });
    await expect(admin.query(`UPDATE qev.audit_item SET evidence = 'x' WHERE audit_id = $1`, [auditId])).rejects.toThrow(/closed audit cannot be changed/);
    expect((await prog())[0]).toMatchObject({ status: "closed", openCapas: 0 });
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type = 'qev.audit.closed'`, [s.tenantId]);
    expect(events.rowCount).toBe(1);
    expect((await as(app, s, s.outsider, (c) => qualityHistory(c, auditId))).map((h) => h.action)).toEqual(expect.arrayContaining(["qev.audit.planned", "qev.audit.finding"]));
  });

  it("cancels planned audits, flags overdue ones, lists the auditor's tasks and keeps tenants apart", async () => {
    const s = await setup();
    const old = await as(app, s, s.head, (c) => planAudit(c, plan(s, { title: "Purchasing", plannedDate: "2020-01-10", auditeeIds: [s.owner, s.operator] })));
    const later = await as(app, s, s.head, (c) => planAudit(c, plan(s, { kind: "for_cause", plannedDate: "2999-01-10" })));
    expect((await as(app, s, s.outsider, (c) => auditProgramme(c, 2020)))[0]).toMatchObject({ number: old.number, overdue: true });
    expect((await as(app, s, s.auditor, (c) => listMyQualityTasks(c, s.auditor))).map((t) => [t.number, t.task])).toEqual([[old.number, "conduct_audit"], [later.number, "conduct_audit"]]);
    expect(await act(s, s.head, old.auditId, "cancel", { sig: false })).toMatchObject({ ok: false, code: "reason_required" });
    expect(await act(s, s.head, old.auditId, "cancel", { reason: "Merged into the next audit", sig: false })).toMatchObject({ ok: true, status: "cancelled" });
    await act(s, s.auditor, later.auditId, "start");
    expect(await act(s, s.auditor, later.auditId, "report", { summary: "No findings." })).toEqual({ ok: true, status: "reported", capasRaised: [] });
    expect(await act(s, s.head, later.auditId, "close")).toMatchObject({ ok: true, status: "closed" });
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "qev.audit.closure", { auditId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("pass");
    const other = await setup();
    await expect(as(app, other, other.head, (c) => getAudit(c, old.auditId))).rejects.toThrow(/unknown audit/);
    expect(await as(app, other, other.outsider, (c) => auditProgramme(c, 2020))).toEqual([]);
  });
});
