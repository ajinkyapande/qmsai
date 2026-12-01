import { describe, expect, it } from "vitest";
import { actOnComplaint, decideReportability, getComplaint, listComplaints, logComplaint, recordCustomerResponse, type ComplaintActionInput } from "../src/complaints";
import { cusManifest, CUS_COMPLAINT_WORKFLOW, CUS_REPORT_WORKFLOW } from "../src/index";
import { actOnReport, getReport, listReports, recordFsca, type ReportActionInput } from "../src/reports";
import { defineReportType, defineScreeningQuestion, installCus } from "../src/setup";
import { customerHistory, listMyCustomerTasks } from "../src/tasks";
import { adminPool, appPool, as, secret, setupTenant, signature, verifier, type CusSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const complaint = { channel: "email" as const, customer: "City Hospital", product: "Sterilization pouch 100x200", lotRef: "L2612", description: "Pouch seal opened during transport", occurredOn: "2026-11-20", awareOn: "2026-11-25" };
const cAct = (s: CusSetup, userId: string, complaintId: string, input: ComplaintActionInput, sig = true) =>
  as(app, s, userId, (c) => actOnComplaint(c, { gates: s.gates, verifier }, { complaintId, ...input, ...(sig ? { signature } : {}) }));
const rAct = (s: CusSetup, userId: string, reportId: string, input: ReportActionInput, sig = true) =>
  as(app, s, userId, (c) => actOnReport(c, { gates: s.gates, verifier }, { reportId, ...input, ...(sig ? { signature } : {}) }));
const decide = (s: CusSetup, complaintId: string, extra: Partial<Parameters<typeof decideReportability>[2]> = {}) =>
  as(app, s, s.ra, (c) => decideReportability(c, verifier, { complaintId, answers: { death_injury: false, malfunction: false }, reportable: false, rationale: "No injury possible", credentials: secret, ...extra }));

describe('@req("CUS-REQ-001") setup', () => {
  it("installs with numbering, screening questions and report types; validated and audited", async () => {
    const s = await setupTenant(app, admin, { install: false });
    await expect(as(app, s, s.admin, (c) => installCus(c, { complaintScheme: "nope", reportScheme: "vig" }))).rejects.toThrow(/unknown numbering scheme/);
    await expect(as(app, s, s.qa, (c) => installCus(c, { complaintScheme: "cmp", reportScheme: "vig" }))).rejects.toThrow(/cus.admin/);
    await expect(as(app, s, s.service, (c) => logComplaint(c, complaint))).rejects.toThrow(/not installed/);
    await as(app, s, s.admin, (c) => installCus(c, { complaintScheme: "cmp", reportScheme: "vig" }));
    await expect(as(app, s, s.admin, (c) => defineScreeningQuestion(c, { key: "x", text: " ", position: 1 }))).rejects.toThrow(/question/);
    await expect(as(app, s, s.admin, (c) => defineReportType(c, { key: "x", jurisdiction: "EU", name: "x", deadlineDays: -1 }))).rejects.toThrow();
    await as(app, s, s.admin, (c) => defineScreeningQuestion(c, { key: "q", text: "Old question", position: 1, active: false }));
    expect(cusManifest.workflows).toEqual([CUS_COMPLAINT_WORKFLOW.key, CUS_REPORT_WORKFLOW.key, "cus.notice"]);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'cus.%'`, [s.tenantId]);
    expect(audit.rows.map((r) => r.action)).toEqual(["cus.configured", "cus.screening_question.defined"]);
  });
});

describe('@req("CUS-REQ-002") @req("CUS-REQ-003") @req("CUS-REQ-004") @req("CUS-REQ-005") @req("CUS-REQ-006") reportable complaint', () => {
  it("logs, investigates, decides reportability, submits reports with deadlines, responds and closes", async () => {
    const s = await setupTenant(app, admin);
    const { complaintId, number } = await as(app, s, s.service, (c) => logComplaint(c, complaint));
    expect(number).toBe("CMP-001");
    await expect(as(app, s, s.qa, (c) => logComplaint(c, complaint))).rejects.toThrow(/cus.complaint.log/);
    await expect(as(app, s, undefined, (c) => logComplaint(c, complaint))).rejects.toThrow(/no signed-in user/);
    const notes = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'cus.complaint_logged'`, [s.tenantId]);
    expect(notes.rows.map((n) => n.user_id).sort()).toEqual([s.qa, s.ra].sort());
    // Investigation: justification or root cause.
    expect(await cAct(s, s.qa, complaintId, { action: "investigate", investigated: false })).toMatchObject({ ok: false, message: /justify/ });
    expect(await cAct(s, s.qa, complaintId, { action: "investigate", investigated: true })).toMatchObject({ ok: false, message: /root-cause/ });
    expect(await cAct(s, s.ra, complaintId, { action: "investigate", investigated: true, rcaMethod: "5_why", rootCause: "x" })).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await cAct(s, s.qa, complaintId, { action: "investigate", investigated: true, rcaMethod: "fishbone", rootCause: "Sealing temperature drift on line 2", externalParty: "Sterilizer informed", capaRef: "RGI-CAPA-007" })).toEqual({ ok: true, status: "investigated" });
    // Closure waits for reportability, reports and response.
    expect(await cAct(s, s.qa, complaintId, { action: "close" })).toMatchObject({ ok: false, message: "the reportability decision is missing" });
    await expect(decide(s, complaintId, { answers: { death_injury: true } })).rejects.toThrow(/answer the screening question malfunction/);
    await expect(decide(s, complaintId, { rationale: " " })).rejects.toThrow(/rationale/);
    await expect(decide(s, complaintId, { reportable: true })).rejects.toThrow(/at least one report type/);
    await expect(decide(s, complaintId, { reportTypes: ["cdsco"] })).rejects.toThrow(/no reports/);
    await expect(decide(s, complaintId, { reportable: true, reportTypes: ["nope"] })).rejects.toThrow(/unknown report type/);
    expect(await decide(s, complaintId, { reportable: true, credentials: { password: "bad" }, reportTypes: ["cdsco"] })).toMatchObject({ ok: false });
    const decided = await decide(s, complaintId, { answers: { death_injury: true, malfunction: true }, reportable: true, rationale: "Could lead to non-sterile use", reportTypes: ["mdr_serious", "cdsco"] });
    expect(decided).toEqual({ ok: true, reports: ["VIG-001", "VIG-002"] });
    await expect(decide(s, complaintId)).rejects.toThrow(/already recorded/);
    let c = await as(app, s, s.outsider, (cl) => getComplaint(cl, complaintId));
    expect(c.reports.map((r) => [r.number, r.jurisdiction, r.dueOn, r.status])).toEqual([["VIG-001", "EU", "2026-12-10", "draft"], ["VIG-002", "India", "2026-12-25", "draft"]]);
    expect(c.screening).toEqual({ death_injury: true, malfunction: true });
    const reportId = c.reports[0]?.reportId as string;
    expect(await cAct(s, s.qa, complaintId, { action: "close" })).toMatchObject({ ok: false, message: "2 regulatory report(s) not submitted yet" });
    // Reports: submit (signed, proof), acknowledge, FSCA, close.
    expect(await rAct(s, s.ra, reportId, { action: "submit", submittedOn: "2026-12-05", authorityRef: " ", proof: "x" })).toMatchObject({ ok: false, message: /authority/ });
    expect(await rAct(s, s.qa, reportId, { action: "submit", submittedOn: "2026-12-05", authorityRef: "EUD-123", proof: "Portal receipt" })).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await rAct(s, s.ra, reportId, { action: "submit", submittedOn: "2026-12-05", authorityRef: "EUD-123", proof: "Portal receipt PDF" })).toEqual({ ok: true, status: "submitted" });
    expect(await rAct(s, s.ra, reportId, { action: "acknowledge", acknowledgedOn: "x" }, false)).toMatchObject({ ok: false, message: /acknowledgement date/ });
    expect(await rAct(s, s.ra, reportId, { action: "acknowledge", acknowledgedOn: "2026-12-06" }, false)).toEqual({ ok: true, status: "acknowledged" });
    await expect(as(app, s, s.ra, (cl) => recordFsca(cl, { reportId, fsca: " " }))).rejects.toThrow(/describe/);
    await as(app, s, s.ra, (cl) => recordFsca(cl, { reportId, fsca: "Field safety notice to 3 hospitals" }));
    expect(await rAct(s, s.ra, reportId, { action: "close" })).toEqual({ ok: true, status: "closed" });
    await expect(as(app, s, s.ra, (cl) => recordFsca(cl, { reportId, fsca: "late" }))).rejects.toThrow(/closed/);
    await expect(admin.query(`UPDATE cus.report SET proof = 'x' WHERE id = $1`, [reportId])).rejects.toThrow(/closed record/);
    expect(await as(app, s, s.outsider, (cl) => getReport(cl, reportId))).toMatchObject({ authorityRef: "EUD-123", acknowledgedOn: "2026-12-06", fsca: "Field safety notice to 3 hospitals", overdue: false });
    const second = c.reports[1]?.reportId as string;
    await rAct(s, s.ra, second, { action: "submit", submittedOn: "2027-01-02", authorityRef: "CDSCO-9", proof: "Email receipt" });
    const submitted = await admin.query(`SELECT payload->>'late' AS late FROM kernel.outbox WHERE tenant_id = $1 AND type = 'cus.report.submitted' ORDER BY position`, [s.tenantId]);
    expect(submitted.rows.map((r) => r.late)).toEqual(["false", "true"]);
    // Response, then closure.
    expect(await cAct(s, s.qa, complaintId, { action: "close" })).toMatchObject({ ok: false, message: "record the response to the customer" });
    await expect(as(app, s, s.qa, (cl) => recordCustomerResponse(cl, { complaintId, respondedOn: "2026-12-07", summary: " " }))).rejects.toThrow(/summarise/);
    await as(app, s, s.qa, (cl) => recordCustomerResponse(cl, { complaintId, respondedOn: "2026-12-07", summary: "Replacement sent; investigation summary shared" }));
    expect(await cAct(s, s.qa, complaintId, { action: "close" })).toEqual({ ok: true, status: "closed" });
    c = await as(app, s, s.outsider, (cl) => getComplaint(cl, complaintId));
    expect(c).toMatchObject({ status: "closed", reportable: true, capaRef: "RGI-CAPA-007", externalParty: "Sterilizer informed", responseOn: "2026-12-07" });
    await expect(as(app, s, s.qa, (cl) => recordCustomerResponse(cl, { complaintId, respondedOn: "2026-12-08", summary: "x" }))).rejects.toThrow(/closed/);
    await expect(decide(s, complaintId)).rejects.toThrow(/closed/);
    await expect(admin.query(`UPDATE cus.complaint SET customer = 'x' WHERE id = $1`, [complaintId])).rejects.toThrow(/closed record/);
    const sigs = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2 ORDER BY signed_at`, [s.tenantId, complaintId]);
    expect(sigs.rows.map((r) => r.meaning)).toEqual(["Complaint investigated", "Reportability decided", "Complaint closed"]);
    expect((await as(app, s, s.outsider, (cl) => customerHistory(cl, complaintId))).map((h) => h.action)).toEqual(expect.arrayContaining(["cus.complaint.logged", "cus.reportability.decided", "cus.complaint.responded"]));
    const due = await admin.query(`SELECT status FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'cus.report_due' ORDER BY created_at`, [s.tenantId]);
    expect(due.rows.map((d) => d.status)).toEqual(["done", "done"]);
    const closedEvents = await admin.query(`SELECT count(*)::int AS n FROM kernel.outbox WHERE tenant_id = $1 AND type = 'cus.complaint.closed'`, [s.tenantId]);
    expect(closedEvents.rows[0].n).toBe(1);
    await expect(as(app, s, s.outsider, (cl) => getComplaint(cl, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown complaint/);
    await expect(as(app, s, s.outsider, (cl) => getReport(cl, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown report/);
  });
});

describe('@req("CUS-REQ-006") @req("CUS-REQ-007") registers, tasks, cancellation and isolation', () => {
  it("handles a non-investigated complaint, lists tasks and overdue reports, and keeps tenants apart", async () => {
    const s = await setupTenant(app, admin);
    const tasks = (userId: string) => as(app, s, userId, (c) => listMyCustomerTasks(c, userId));
    const { lotRef: _l, occurredOn: _o, ...minimal } = complaint;
    const a = await as(app, s, s.service, (c) => logComplaint(c, minimal));
    expect((await tasks(s.qa)).map((t) => t.task)).toEqual(["investigate", "respond"]);
    expect((await tasks(s.ra)).map((t) => t.task)).toEqual(["decide_reportability"]);
    expect(await cAct(s, s.qa, a.complaintId, { action: "investigate", investigated: false, note: "Same cause as CMP-000, already under CAPA" })).toMatchObject({ ok: true });
    await decide(s, a.complaintId);
    await as(app, s, s.qa, (c) => recordCustomerResponse(c, { complaintId: a.complaintId, respondedOn: "2026-11-30", summary: "Explained" }));
    expect((await tasks(s.qa)).map((t) => t.task)).toEqual(["close"]);
    expect(await cAct(s, s.qa, a.complaintId, { action: "close" })).toMatchObject({ ok: true, status: "closed" });
    // An old reportable complaint: its report is overdue.
    const b = await as(app, s, s.service, (c) => logComplaint(c, { ...complaint, awareOn: "2020-01-01" }));
    await decide(s, b.complaintId, { reportable: true, rationale: "Serious", reportTypes: ["cdsco"] });
    expect((await as(app, s, s.outsider, (c) => listReports(c)))[0]).toMatchObject({ overdue: true, status: "draft" });
    expect((await tasks(s.ra)).map((t) => t.task)).toEqual(["submit_report"]);
    // Logged in error: cancel with a reason.
    const e = await as(app, s, s.service, (c) => logComplaint(c, complaint));
    expect(await cAct(s, s.qa, e.complaintId, { action: "cancel", reason: "Duplicate of CMP-001" }, false)).toEqual({ ok: true, status: "cancelled" });
    expect((await as(app, s, s.outsider, (c) => listComplaints(c))).map((x) => [x.number, x.status])).toEqual([[e.number, "cancelled"], [b.number, "open"], [a.number, "closed"]]);
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "cus.complaint.closure", { complaintId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("fail");
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listComplaints(c))).toEqual([]);
    await expect(as(app, other, other.qa, (c) => getComplaint(c, a.complaintId))).rejects.toThrow(/unknown complaint/);
  });
});
