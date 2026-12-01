import { describe, expect, it } from "vitest";
import { draftAgreement, listAgreements, makeAgreementEffective, reviewAgreement, terminateAgreement } from "../src/agreements";
import { approvalFor, approvedVendorList } from "../src/avl";
import { evaluateSupplier, listEvaluations } from "../src/evaluations";
import { supManifest, SUP_APPROVAL_WORKFLOW } from "../src/index";
import { configureEvaluation, defineCriterion, defineScope, defineSupplierClass, installSup } from "../src/setup";
import { actOnApproval, getSupplier, listSuppliers, registerSupplier, requestApproval, supplierHistory, updateSupplier, type ApprovalAction } from "../src/suppliers";
import { adminPool, appPool, as, secret, setupTenant, signature, verifier, type SupSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const act = (s: SupSetup, userId: string, approvalId: string, action: ApprovalAction, reason?: string, password = "secret") =>
  as(app, s, userId, (c) => actOnApproval(c, { gates: s.gates, verifier }, { approvalId, action, signature: { credentials: { password } }, ...(reason ? { reason } : {}) }));

describe('@req("SUP-REQ-001") classes, scopes and criteria', () => {
  it("are configured by the SUP admin, validated and audited", async () => {
    const s = await setupTenant(app, admin);
    const cfg = <T,>(userId: string, fn: Parameters<typeof as<T>>[3]) => as(app, s, userId, fn);
    await expect(cfg(s.scm, (c) => defineScope(c, { key: "x", name: "X", outsourced: false }))).rejects.toThrow(/sup.admin/);
    await expect(cfg(s.admin, (c) => defineSupplierClass(c, { code: "a", name: "x", agreementRequired: false, evaluationIntervalMonths: null, agreementReviewMonths: null }))).rejects.toThrow(/upper-case/);
    await expect(cfg(s.admin, (c) => defineCriterion(c, { key: "q", name: "Q", weight: 0 }))).rejects.toThrow();
    await expect(cfg(s.admin, (c) => configureEvaluation(c, { acceptableMin: 80, conditionalMin: null }))).rejects.toThrow(/both/);
    await expect(cfg(s.admin, (c) => configureEvaluation(c, { acceptableMin: 60, conditionalMin: 80 }))).rejects.toThrow(/must not exceed/);
    await cfg(s.admin, (c) => configureEvaluation(c, { acceptableMin: null, conditionalMin: null }));
    const audit = await admin.query(`SELECT count(*)::int AS n FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'sup.%'`, [s.tenantId]);
    expect(audit.rows[0].n).toBe(8); // install, 2 classes, 2 scopes, 2 criteria, settings
    expect(supManifest.workflows).toEqual([SUP_APPROVAL_WORKFLOW.key]);
    await expect(cfg(s.scm, (c) => installSup(c))).rejects.toThrow(/sup.admin/);
  });
});

describe('@req("SUP-REQ-002") supplier register', () => {
  it("registers suppliers with SAP code and class, refuses duplicates, and audits changes", async () => {
    const s = await setupTenant(app, admin);
    const id = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Film Co", erpCode: "V0001", contact: "a@film.example" }));
    await expect(as(app, s, s.scm, (c) => registerSupplier(c, { name: "Other", erpCode: "V0001" }))).rejects.toThrow(/already registered/);
    await expect(as(app, s, s.scm, (c) => registerSupplier(c, { name: "X", classCode: "A" }))).rejects.toThrow(/rationale/);
    await expect(as(app, s, s.scm, (c) => registerSupplier(c, { name: "X", classCode: "Z", classRationale: "x" }))).rejects.toThrow(/unknown supplier class/);
    await expect(as(app, s, s.qa, (c) => registerSupplier(c, { name: "X" }))).rejects.toThrow(/sup.supplier.manage/);
    await expect(as(app, s, undefined, (c) => registerSupplier(c, { name: "X" }))).rejects.toThrow(/no signed-in user/);
    const other = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Other", erpCode: "V0002" }));
    await expect(as(app, s, s.scm, (c) => updateSupplier(c, { supplierId: id, name: "Film Co", erpCode: "V0002" }))).rejects.toThrow(/already registered/);
    await as(app, s, s.scm, (c) => updateSupplier(c, { supplierId: id, name: "Film Co Pvt Ltd", erpCode: "V0001", classCode: "A", classRationale: "Sterile barrier material" }));
    expect(await as(app, s, s.outsider, (c) => getSupplier(c, id))).toMatchObject({ name: "Film Co Pvt Ltd", classCode: "A", className: "Critical", approvals: [] });
    expect((await as(app, s, s.outsider, (c) => listSuppliers(c))).map((x) => x.supplierId)).toEqual([id, other]);
    await expect(as(app, s, s.outsider, (c) => getSupplier(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown supplier/);
    await as(app, s, s.scm, (c) => updateSupplier(c, { supplierId: other, name: "Other Co" }));
    expect(await as(app, s, s.outsider, (c) => getSupplier(c, other))).toMatchObject({ erpCode: null, classCode: null, contact: "" });
    const history = await as(app, s, s.outsider, (c) => supplierHistory(c, id));
    expect(history.map((h) => h.action)).toEqual(["sup.supplier.registered", "sup.supplier.updated"]);
  });
});

describe('@req("SUP-REQ-003") @req("SUP-REQ-004") @req("SUP-REQ-008") approval per scope', () => {
  it("approves only with a class and the required agreement, then moves through the lifecycle with signatures", async () => {
    const s = await setupTenant(app, admin);
    const sid = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Steri Co", erpCode: "V0100" }));
    const eto = await as(app, s, s.scm, (c) => requestApproval(c, { supplierId: sid, scopeKey: "eto" }));
    await expect(as(app, s, s.scm, (c) => requestApproval(c, { supplierId: sid, scopeKey: "eto" }))).rejects.toThrow(/already has an approval/);
    await expect(as(app, s, s.scm, (c) => requestApproval(c, { supplierId: sid, scopeKey: "ghost" }))).rejects.toThrow(/unknown scope/);
    expect(await act(s, s.qa, eto, "approve")).toMatchObject({ ok: false, code: "gate_failed", message: "the supplier has no class yet" });
    await as(app, s, s.scm, (c) => updateSupplier(c, { supplierId: sid, name: "Steri Co", erpCode: "V0100", classCode: "A", classRationale: "Sterilizes our product" }));
    expect(await act(s, s.qa, eto, "approve")).toMatchObject({ ok: false, code: "gate_failed", message: "no effective quality agreement covers this scope" });
    const ag = await as(app, s, s.scm, (c) => draftAgreement(c, { supplierId: sid, title: "EtO quality agreement", reference: "QA-AGR-01", scopeKeys: ["eto"] }));
    expect(await act(s, s.qa, eto, "approve")).toMatchObject({ ok: false, code: "gate_failed" }); // still a draft
    await as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag, effectiveDate: "2026-12-01", credentials: secret }));
    expect(await act(s, s.scm, eto, "approve")).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, s.qa, eto, "approve", undefined, "bad")).toMatchObject({ ok: false });
    expect(await act(s, s.qa, eto, "approve")).toEqual({ ok: true, status: "approved" });
    expect(await act(s, s.qa, eto, "condition")).toMatchObject({ ok: false, code: "reason_required" });
    expect(await act(s, s.qa, eto, "condition", "Evaluation 65%")).toEqual({ ok: true, status: "conditional" });
    expect(await act(s, s.qa, eto, "suspend", "Repeated sterility failures")).toEqual({ ok: true, status: "suspended" });
    expect(await act(s, s.qa, eto, "release", "Root cause fixed")).toEqual({ ok: true, status: "approved" });
    expect(await act(s, s.qa, eto, "discontinue", "Moved to another sterilizer")).toEqual({ ok: true, status: "discontinued" });
    await expect(admin.query(`UPDATE sup.approval SET status = 'approved' WHERE id = $1`, [eto])).rejects.toThrow(/discontinued approval cannot be changed/);
    await expect(as(app, s, s.qa, (c) => actOnApproval(c, { gates: s.gates, verifier }, { approvalId: "00000000-0000-0000-0000-000000000000", action: "approve", signature }))).rejects.toThrow(/unknown approval/);
    const events = await admin.query(`SELECT payload->>'to' AS to FROM kernel.outbox WHERE tenant_id = $1 AND type = 'sup.supplier.status_changed' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((r) => r.to)).toEqual(["approved", "conditional", "suspended", "approved", "discontinued"]);
    const sig = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_type = 'sup.approval' ORDER BY signed_at`, [s.tenantId]);
    expect(sig.rows.map((r) => r.meaning)).toEqual(["Supplier approved", "Supplier conditionally approved", "Supplier suspended", "Supplier released", "Supplier discontinued"]);
    expect((await as(app, s, s.outsider, (c) => supplierHistory(c, sid))).length).toBeGreaterThan(8);
    // A low-risk supplier needs no agreement and can be disqualified.
    const low = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Carton Co", classCode: "C", classRationale: "Outer cartons" }));
    const film = await as(app, s, s.scm, (c) => requestApproval(c, { supplierId: low, scopeKey: "film" }));
    expect(await act(s, s.qa, film, "disqualify", "Failed audit")).toEqual({ ok: true, status: "disqualified" });
    expect((await as(app, s, s.outsider, (c) => approvedVendorList(c))).map((r) => [r.supplierName, r.status, r.lastEvaluation])).toEqual([
      ["Carton Co", "disqualified", null],
      ["Steri Co", "discontinued", null],
    ]);
    const gate = await as(app, s, s.qa, (c) => s.gates.evaluate(c, "sup.approval.approve", { approvalId: "00000000-0000-0000-0000-000000000000" }));
    expect(gate.outcome).toBe("fail");
  });
});

describe('@req("SUP-REQ-005") quality agreements', () => {
  it("drafts, makes effective with a review date, reviews and terminates, all signed", async () => {
    const s = await setupTenant(app, admin);
    const sid = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Lab Co", classCode: "A", classRationale: "Micro testing" }));
    await expect(as(app, s, s.scm, (c) => draftAgreement(c, { supplierId: sid, title: "T", reference: "R", scopeKeys: ["ghost"] }))).rejects.toThrow(/unknown scope/);
    await expect(as(app, s, s.scm, (c) => draftAgreement(c, { supplierId: sid, title: "T", reference: "R", scopeKeys: [] }))).rejects.toThrow(/at least one scope/);
    const ag = await as(app, s, s.scm, (c) => draftAgreement(c, { supplierId: sid, title: "Testing agreement", reference: "QA-AGR-02", scopeKeys: ["eto", "eto"] }));
    expect(await as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag, effectiveDate: "2026-12-01", credentials: { password: "bad" } }))).toMatchObject({ ok: false });
    await expect(as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag, effectiveDate: "1/12/26", credentials: secret }))).rejects.toThrow(/YYYY-MM-DD/);
    expect(await as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag, effectiveDate: "2026-12-01", credentials: secret }))).toEqual({ ok: true, reviewDue: "2027-12-01" });
    await expect(as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag, effectiveDate: "2026-12-01", credentials: secret }))).rejects.toThrow(/effective/);
    const due = () => admin.query(`SELECT status FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'sup.agreement_review' ORDER BY created_at`, [s.tenantId]);
    expect((await due()).rows.map((r) => r.status)).toEqual(["open"]);
    await expect(as(app, s, s.qa, (c) => reviewAgreement(c, verifier, { agreementId: ag, note: " ", credentials: secret }))).rejects.toThrow(/describe/);
    expect(await as(app, s, s.qa, (c) => reviewAgreement(c, verifier, { agreementId: ag, note: "x", credentials: { password: "bad" } }))).toMatchObject({ ok: false });
    expect(await as(app, s, s.qa, (c) => reviewAgreement(c, verifier, { agreementId: ag, note: "Still valid", credentials: secret }))).toMatchObject({ ok: true });
    expect((await due()).rows.map((r) => r.status)).toEqual(["done", "open"]);
    await expect(as(app, s, s.qa, (c) => terminateAgreement(c, verifier, { agreementId: ag, reason: " ", credentials: secret }))).rejects.toThrow(/reason/);
    expect(await as(app, s, s.qa, (c) => terminateAgreement(c, verifier, { agreementId: ag, reason: "x", credentials: { password: "bad" } }))).toMatchObject({ ok: false });
    expect(await as(app, s, s.qa, (c) => terminateAgreement(c, verifier, { agreementId: ag, reason: "Supplier changed", credentials: secret }))).toEqual({ ok: true });
    expect((await due()).rows.map((r) => r.status)).toEqual(["done", "cancelled"]);
    await expect(as(app, s, s.qa, (c) => terminateAgreement(c, verifier, { agreementId: ag, reason: "again", credentials: secret }))).rejects.toThrow(/terminated/);
    await expect(as(app, s, s.qa, (c) => reviewAgreement(c, verifier, { agreementId: ag, note: "x", credentials: secret }))).rejects.toThrow(/terminated/);
    await expect(admin.query(`UPDATE sup.agreement SET title = 'x' WHERE id = $1`, [ag])).rejects.toThrow(/terminated agreement cannot be changed/);
    const list = await as(app, s, s.outsider, (c) => listAgreements(c, sid));
    expect(list).toEqual([expect.objectContaining({ status: "terminated", scopeKeys: ["eto"], effectiveDate: "2026-12-01", terminatedReason: "Supplier changed" })]);
    // A class without a review interval: no review date.
    const low = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Carton Co", classCode: "C", classRationale: "Cartons" }));
    const ag2 = await as(app, s, s.scm, (c) => draftAgreement(c, { supplierId: low, title: "Supply terms", reference: "R2", scopeKeys: ["film"] }));
    expect(await as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag2, effectiveDate: "2026-12-01", credentials: secret }))).toEqual({ ok: true, reviewDue: null });
    await expect(as(app, s, s.qa, (c) => terminateAgreement(c, verifier, { agreementId: "00000000-0000-0000-0000-000000000000", reason: "x", credentials: secret }))).rejects.toThrow(/unknown agreement/);
  });
});

describe('@req("SUP-REQ-006") @req("SUP-REQ-007") evaluations and the Approved Vendor List', () => {
  it("scores weighted, derives or takes the outcome, schedules the next evaluation and lists the AVL", async () => {
    const s = await setupTenant(app, admin);
    const sid = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Film Co", erpCode: "V0001", classCode: "A", classRationale: "Sterile barrier film" }));
    const film = await as(app, s, s.scm, (c) => requestApproval(c, { supplierId: sid, scopeKey: "film" }));
    const ag = await as(app, s, s.scm, (c) => draftAgreement(c, { supplierId: sid, title: "Film QA", reference: "R", scopeKeys: ["film"] }));
    await as(app, s, s.qa, (c) => makeAgreementEffective(c, verifier, { agreementId: ag, effectiveDate: "2026-12-01", credentials: secret }));
    await act(s, s.qa, film, "approve");
    const evalDue = () => admin.query(`SELECT status FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'sup.evaluation_due' ORDER BY created_at`, [s.tenantId]);
    expect((await evalDue()).rows.map((r) => r.status)).toEqual(["open"]);
    const ev = (scores: Record<string, number>, extra: { outcome?: "acceptable" | "conditional" | "unacceptable"; password?: string } = {}) =>
      as(app, s, s.evaluator, (c) => evaluateSupplier(c, verifier, { supplierId: sid, period: "FY 2026-27", scores, ...(extra.outcome ? { outcome: extra.outcome } : {}), comments: "ok", credentials: { password: extra.password ?? "secret" } }));
    await expect(ev({ quality: 90, delivery: 80 })).rejects.toThrow(/choose the outcome/);
    await expect(ev({ quality: 90 }, { outcome: "acceptable" })).rejects.toThrow(/score delivery/);
    await expect(ev({ quality: 90, delivery: 101 }, { outcome: "acceptable" })).rejects.toThrow(/score delivery/);
    await expect(ev({ quality: 90, delivery: 80, price: 50 }, { outcome: "acceptable" })).rejects.toThrow(/unknown criterion price/);
    expect(await ev({ quality: 90, delivery: 80 }, { outcome: "acceptable", password: "bad" })).toMatchObject({ ok: false });
    expect(await ev({ quality: 90, delivery: 80 }, { outcome: "acceptable" })).toMatchObject({ ok: true, total: 87, outcome: "acceptable" });
    expect((await evalDue()).rows.map((r) => r.status)).toEqual(["done", "open"]);
    await as(app, s, s.admin, (c) => configureEvaluation(c, { acceptableMin: 80, conditionalMin: 60 }));
    expect(await ev({ quality: 70, delivery: 60 })).toMatchObject({ total: 67, outcome: "conditional" });
    expect(await ev({ quality: 40, delivery: 60 })).toMatchObject({ outcome: "unacceptable" });
    expect(await ev({ quality: 100, delivery: 100 })).toMatchObject({ outcome: "acceptable" });
    expect((await as(app, s, s.outsider, (c) => listEvaluations(c, sid))).map((e) => [e.total, e.outcome])).toEqual([[100, "acceptable"], [46, "unacceptable"], [67, "conditional"], [87, "acceptable"]]);
    await expect(as(app, s, s.evaluator, (c) => evaluateSupplier(c, verifier, { supplierId: sid, period: " ", scores: {}, credentials: secret }))).rejects.toThrow(/period/);
    await expect(as(app, s, s.qa, (c) => evaluateSupplier(c, verifier, { supplierId: sid, period: "x", scores: {}, credentials: secret }))).rejects.toThrow(/sup.evaluate/);
    await expect(admin.query(`UPDATE sup.evaluation SET total = 1 WHERE supplier_id = $1`, [sid])).rejects.toThrow();
    // A class without an interval: no next due date.
    const low = await as(app, s, s.scm, (c) => registerSupplier(c, { name: "Carton Co", classCode: "C", classRationale: "Cartons" }));
    const lowFilm = await as(app, s, s.scm, (c) => requestApproval(c, { supplierId: low, scopeKey: "film" }));
    await act(s, s.qa, lowFilm, "approve");
    await as(app, s, s.evaluator, (c) => evaluateSupplier(c, verifier, { supplierId: low, period: "FY 2026-27", scores: { quality: 90, delivery: 90 }, credentials: secret }));
    const avl = await as(app, s, s.outsider, (c) => approvedVendorList(c));
    expect(avl.map((r) => [r.supplierName, r.scopeKey, r.status, r.agreement.status, r.agreement.reviewDue, r.lastEvaluation?.outcome ?? null, r.nextEvaluationDue !== null])).toEqual([
      ["Carton Co", "film", "approved", "none", null, "acceptable", false],
      ["Film Co", "film", "approved", "effective", "2027-12-01", "acceptable", true],
    ]);
    expect(await as(app, s, s.outsider, (c) => approvalFor(c, { erpCode: "V0001", scopeKey: "film" }))).toBe("approved");
    expect(await as(app, s, s.outsider, (c) => approvalFor(c, { supplierId: sid, scopeKey: "eto" }))).toBeNull();
    // Re-approval after conditional does not schedule a second evaluation.
    await act(s, s.qa, film, "condition", "Score 67");
    await act(s, s.qa, film, "approve");
    expect((await evalDue()).rows.filter((r) => r.status === "open")).toHaveLength(1);
    const other = await setupTenant(app, admin, { configure: false });
    expect(await as(app, other, other.outsider, (c) => approvedVendorList(c))).toEqual([]);
    const lone = await as(app, other, other.scm, (c) => registerSupplier(c, { name: "Lone Co" }));
    await expect(as(app, other, other.evaluator, (c) => evaluateSupplier(c, verifier, { supplierId: lone, period: "x", scores: {}, credentials: secret }))).rejects.toThrow(/no evaluation criteria/);
    await expect(as(app, other, other.outsider, (c) => getSupplier(c, sid))).rejects.toThrow(/unknown supplier/);
  });
});
