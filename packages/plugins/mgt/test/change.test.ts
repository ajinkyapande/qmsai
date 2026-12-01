import { withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { addAction, cancelAction, completeAction } from "../src/actions";
import { assessChange } from "../src/assessment";
import { actOnChange, changeAuditTrail, editChange, getChange, listChanges, listMyChangeTasks, raiseChange, type ChangeAction } from "../src/changes";
import { defineChangeType, defineFunction, installMgt } from "../src/setup";
import { adminPool, appPool, as, docEffective, request, secret, setupTenant, signature, verifier, type MgtSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const act = (s: MgtSetup, userId: string, changeId: string, action: ChangeAction, extra: { reason?: string; closureEvidence?: string; signature?: typeof signature } = { signature }) =>
  as(app, s, userId, (c) => actOnChange(c, { gates: s.gates, verifier }, { changeId, action, ...extra }));
const assess = (s: MgtSetup, userId: string, changeId: string, functionKey: string, password = "secret") =>
  as(app, s, userId, (c) =>
    assessChange(c, verifier, { changeId, functionKey, qmsImpact: "SOP SCM-006 needs the new temperature", deviceImpact: "None: within validated range", authorityNotification: false, comments: "ok", credentials: { password } }),
  );
const notes = async (s: MgtSetup, kind: string) =>
  (await admin.query<{ user_id: string; title: string }>(`SELECT user_id, title FROM kernel.notification WHERE tenant_id = $1 AND kind = $2`, [s.tenantId, kind])).rows;

describe('@req("MGT-REQ-001") functions and change types', () => {
  it("are defined by an MGT admin, validated and audited", async () => {
    const s = await setupTenant(app, admin);
    const def = (userId: string, fn: Parameters<typeof as>[3]) => as(app, s, userId, fn);
    await expect(def(s.admin, (c) => defineFunction(c, { key: "reg", name: "Regulatory", roleKey: "ghost" }))).rejects.toThrow(/unknown role ghost/);
    await expect(def(s.admin, (c) => defineChangeType(c, { code: "ARTWORK", name: "Artwork", functions: ["reg"], actionTemplate: [] }))).rejects.toThrow(/unknown function reg/);
    await expect(def(s.admin, (c) => defineChangeType(c, { code: "ARTWORK", name: "Artwork", functions: [], actionTemplate: [] }))).rejects.toThrow(/at least one function/);
    await expect(def(s.initiator, (c) => defineFunction(c, { key: "reg", name: "Regulatory", roleKey: "qa" }))).rejects.toThrow(/mgt.admin/);
    await expect(def(s.admin, (c) => installMgt(c, { numberingScheme: "nope" }))).rejects.toThrow(/unknown numbering scheme/);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'mgt.%' ORDER BY seq`, [s.tenantId]);
    expect(audit.rows.map((r) => r.action)).toEqual(["mgt.installed", "mgt.function.defined", "mgt.function.defined", "mgt.change_type.defined", "mgt.change_type.defined"]);
  });
});

describe('@req("MGT-REQ-002") raising a change', () => {
  it("numbers the request, fixes its assessing functions and lets only the initiator edit the draft", async () => {
    const s = await setupTenant(app, admin);
    const r = await as(app, s, s.initiator, (c) => raiseChange(c, request));
    expect(r.number).toBe("CC-001");
    const ch = await as(app, s, s.initiator, (c) => getChange(c, r.changeId));
    expect(ch).toMatchObject({ status: "draft", functions: ["qa", "production"], typeName: "Process change", targetDate: "2027-01-31", impacted: ["Pouch sealing", "7.5.6"] });
    await as(app, s, s.initiator, (c) => editChange(c, { ...request, changeId: r.changeId, title: "Change sealing temperature to 170 °C" }));
    expect((await as(app, s, s.initiator, (c) => getChange(c, r.changeId))).title).toBe("Change sealing temperature to 170 °C");
    const other = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
      const { createUser, assignRole } = await import("@qms/kernel");
      const id = await createUser(c, { email: "other@x.example", displayName: "other" });
      await assignRole(c, { userId: id, roleKey: "initiator", reason: "x" });
      return id;
    });
    await expect(as(app, s, other, (c) => editChange(c, { ...request, changeId: r.changeId }))).rejects.toThrow(/only the initiator/);
    await act(s, s.initiator, r.changeId, "submit");
    await expect(as(app, s, s.initiator, (c) => editChange(c, { ...request, changeId: r.changeId }))).rejects.toThrow(/only a draft/);
    await expect(as(app, s, s.initiator, (c) => raiseChange(c, { ...request, typeCode: "NOPE" }))).rejects.toThrow(/unknown change type/);
    await expect(as(app, s, s.qa, (c) => raiseChange(c, request))).rejects.toThrow(/mgt.change.raise/);
    await expect(as(app, s, undefined, (c) => raiseChange(c, request))).rejects.toThrow(/no signed-in user/);
    await expect(as(app, s, s.initiator, (c) => raiseChange(c, { ...request, targetDate: "31/01/2027" }))).rejects.toThrow();
    await expect(as(app, s, s.initiator, (c) => getChange(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown change/);
    const bare = await setupTenant(app, admin, { install: false });
    await expect(as(app, bare, bare.initiator, (c) => raiseChange(c, request))).rejects.toThrow(/not installed/);
  });
});

describe('@req("MGT-REQ-003") @req("MGT-REQ-004") assessment and disposition', () => {
  it("asks each function, records signed assessments, and blocks approval until all are in", async () => {
    const s = await setupTenant(app, admin);
    const { changeId } = await as(app, s, s.initiator, (c) => raiseChange(c, request));
    expect(await act(s, s.initiator, changeId, "submit")).toEqual({ ok: true, status: "assessment" });
    expect((await notes(s, "mgt.assessment_requested")).map((n) => n.user_id).sort()).toEqual([s.qa, s.production].sort());
    expect(await act(s, s.qaHead, changeId, "approve")).toMatchObject({ ok: false, code: "gate_failed" });
    expect(await assess(s, s.qa, changeId, "production")).toMatchObject({ ok: false, code: "not_your_function" });
    await expect(as(app, s, s.qa, (c) => assessChange(c, verifier, { changeId, functionKey: "qa", qmsImpact: " ", deviceImpact: "x", authorityNotification: false, credentials: secret }))).rejects.toThrow(/describe the impact/);
    expect(await assess(s, s.qa, changeId, "qa", "bad")).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await assess(s, s.qa, changeId, "qa")).toEqual({ ok: true, complete: false });
    expect(await assess(s, s.qa, changeId, "qa")).toMatchObject({ ok: false, code: "already_assessed" });
    expect(await assess(s, s.qa, changeId, "regulatory")).toMatchObject({ ok: false, code: "not_required" });
    expect(await assess(s, s.production, changeId, "production")).toEqual({ ok: true, complete: true });
    expect((await notes(s, "mgt.ready_for_disposition")).map((n) => n.user_id)).toEqual([s.qaHead]);
    expect(await act(s, s.qaHead, changeId, "approve")).toEqual({ ok: true, status: "implementation" });
    expect(await assess(s, s.qa, changeId, "qa")).toMatchObject({ ok: false, code: "not_in_assessment" });
    const ch = await as(app, s, s.qaHead, (c) => getChange(c, changeId));
    expect(ch.assessments.map((a) => [a.functionKey, a.authorityNotification])).toEqual([["qa", false], ["production", false]]);
    const sig = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2 ORDER BY signed_at`, [s.tenantId, changeId]);
    expect(sig.rows.map((r) => r.meaning)).toEqual(["Change requested", "Impact assessed — qa", "Impact assessed — production", "Approved for implementation"]);
    await expect(admin.query(`UPDATE mgt.assessment SET qms_impact = 'x' WHERE change_id = $1`, [changeId])).rejects.toThrow();
  });

  it("rejects with a reason, cancels drafts, and refuses wrong roles", async () => {
    const s = await setupTenant(app, admin);
    const a = await as(app, s, s.initiator, (c) => raiseChange(c, { ...request, typeCode: "FACILITY" }));
    await act(s, s.initiator, a.changeId, "submit");
    expect(await act(s, s.qaHead, a.changeId, "reject", { signature })).toMatchObject({ ok: false, code: "reason_required" });
    expect(await act(s, s.qaHead, a.changeId, "reject", { signature, reason: "Not justified" })).toEqual({ ok: true, status: "rejected" });
    expect((await notes(s, "mgt.change_rejected")).map((n) => n.title)).toEqual([`Rejected: ${(await as(app, s, s.qaHead, (c) => getChange(c, a.changeId))).number}`]);
    await expect(admin.query(`UPDATE mgt.change SET title = 'x' WHERE id = $1`, [a.changeId])).rejects.toThrow(/rejected change cannot be changed/);
    const b = await as(app, s, s.initiator, (c) => raiseChange(c, request));
    expect(await act(s, s.qa, b.changeId, "submit")).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, s.initiator, b.changeId, "cancel", { reason: "Duplicate" })).toEqual({ ok: true, status: "cancelled" });
  });
});

describe('@req("MGT-REQ-005") @req("MGT-REQ-006") @req("MGT-REQ-007") actions and closure', () => {
  async function approved(s: MgtSetup) {
    const { changeId } = await as(app, s, s.initiator, (c) => raiseChange(c, request));
    await act(s, s.initiator, changeId, "submit");
    await assess(s, s.qa, changeId, "qa");
    await assess(s, s.production, changeId, "production");
    await act(s, s.qaHead, changeId, "approve");
    return changeId;
  }

  it("generates the template checklist, completes actions by evidence or DOC events, and closes signed", async () => {
    const s = await setupTenant(app, admin);
    const changeId = await approved(s);
    let ch = await as(app, s, s.initiator, (c) => getChange(c, changeId));
    expect(ch.actions.map((a) => [a.kind, a.title, a.ownerUserId, a.dueDate, a.status])).toEqual([
      ["document", "Revise affected SOPs", s.initiator, "2027-01-31", "open"],
      ["training", "Train operators", s.initiator, "2027-01-31", "open"],
    ]);
    const due = await admin.query(`SELECT count(*)::int AS n FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'mgt.change_action' AND status = 'open'`, [s.tenantId]);
    expect(due.rows[0].n).toBe(2);
    // A document action linked to RGI-SOP-SCM-006 completes when DOC makes a new revision effective.
    const docAction = await as(app, s, s.initiator, (c) => addAction(c, { changeId, kind: "document", title: "Revise SCM-006", ownerUserId: s.production, dueDate: "2027-01-20", docNumber: "RGI-SOP-SCM-006" }));
    await docEffective(app, s, "RGI-SOP-SCM-999");
    await docEffective(app, s, "RGI-SOP-SCM-006", 3);
    ch = await as(app, s, s.initiator, (c) => getChange(c, changeId));
    expect(ch.actions.find((a) => a.actionId === docAction)).toMatchObject({ status: "done", evidence: "RGI-SOP-SCM-006 Rev 03 effective 2027-01-15" });
    // Closing needs every action finished and closure evidence.
    expect(await act(s, s.qaHead, changeId, "close", { signature, closureEvidence: "All done" })).toMatchObject({ ok: false, code: "gate_failed" });
    const [sops, training] = ch.actions.filter((a) => a.actionId !== docAction);
    await expect(as(app, s, s.production, (c) => completeAction(c, { actionId: sops!.actionId, evidence: "x" }))).rejects.toThrow(/only the owner or a QA Head/);
    await expect(as(app, s, s.initiator, (c) => completeAction(c, { actionId: sops!.actionId, evidence: " " }))).rejects.toThrow(/evidence/);
    await as(app, s, s.initiator, (c) => completeAction(c, { actionId: sops!.actionId, evidence: "SOP SCM-006 Rev 03" }));
    await expect(as(app, s, s.initiator, (c) => completeAction(c, { actionId: sops!.actionId, evidence: "again" }))).rejects.toThrow(/already done/);
    await expect(as(app, s, s.initiator, (c) => cancelAction(c, { actionId: training!.actionId, reason: "x" }))).rejects.toThrow(/mgt.change.approve/);
    await expect(as(app, s, s.qaHead, (c) => cancelAction(c, { actionId: training!.actionId, reason: " " }))).rejects.toThrow(/reason/);
    await as(app, s, s.qaHead, (c) => cancelAction(c, { actionId: training!.actionId, reason: "Covered by the SOP training" }));
    expect((await notes(s, "mgt.ready_for_closure")).map((n) => n.user_id)).toEqual([s.qaHead]);
    expect(await act(s, s.qaHead, changeId, "close", { signature })).toMatchObject({ ok: false, code: "evidence_required" });
    expect(await act(s, s.qaHead, changeId, "close", { signature, closureEvidence: "Seal strength verified on 3 lots" })).toEqual({ ok: true, status: "closed" });
    ch = await as(app, s, s.initiator, (c) => getChange(c, changeId));
    expect(ch).toMatchObject({ status: "closed", closureEvidence: "Seal strength verified on 3 lots" });
    expect(ch.closedAt).toBeInstanceOf(Date);
    await expect(admin.query(`UPDATE mgt.action SET title = 'x' WHERE change_id = $1`, [changeId])).rejects.toThrow(/closed change cannot be changed/);
    await expect(as(app, s, s.initiator, (c) => addAction(c, { changeId, kind: "other", title: "late", ownerUserId: s.initiator, dueDate: "2027-02-01" }))).rejects.toThrow(/being implemented/);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'mgt.%' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((r) => r.type)).toEqual(["mgt.change.approved", "mgt.change.closed"]);
  });

  it("refuses actions from others, inactive owners, unknown actions and approves without a template", async () => {
    const s = await setupTenant(app, admin);
    const changeId = await approved(s);
    await expect(as(app, s, s.outsider, (c) => addAction(c, { changeId, kind: "other", title: "x", ownerUserId: s.qa, dueDate: "2027-02-01" }))).rejects.toThrow(/only the initiator or a QA Head/);
    await admin.query(`UPDATE kernel.app_user SET status = 'disabled' WHERE id = $1`, [s.outsider]);
    await expect(as(app, s, s.initiator, (c) => addAction(c, { changeId, kind: "other", title: "x", ownerUserId: s.outsider, dueDate: "2027-02-01" }))).rejects.toThrow(/active user/);
    const other = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
      const { createUser, assignRole } = await import("@qms/kernel");
      const id = await createUser(c, { email: "other@x.example", displayName: "other" });
      await assignRole(c, { userId: id, roleKey: "initiator", reason: "x" });
      return id;
    });
    await expect(as(app, s, other, (c) => addAction(c, { changeId, kind: "other", title: "x", ownerUserId: s.qa, dueDate: "2027-02-01" }))).rejects.toThrow(/only the initiator or a QA Head/);
    await expect(as(app, s, s.initiator, (c) => completeAction(c, { actionId: "00000000-0000-0000-0000-000000000000", evidence: "x" }))).rejects.toThrow(/unknown action/);
    await expect(withTenant(app, { tenantId: s.tenantId }, (c) => completeAction(c, { actionId: "00000000-0000-0000-0000-000000000000", evidence: "x" }))).rejects.toThrow(/no signed-in user/);
    // A QA Head may add actions and complete anyone's.
    const extra = await as(app, s, s.qaHead, (c) => addAction(c, { changeId, kind: "validation", title: "Requalify sealer", ownerUserId: s.production, dueDate: "2027-02-01" }));
    await as(app, s, s.qaHead, (c) => completeAction(c, { actionId: extra, evidence: "OQ report VR-12" }));
    // A facility change has no template: it can close right after approval.
    const { changeId: fac } = await as(app, s, s.initiator, (c) => raiseChange(c, { ...request, typeCode: "FACILITY" }));
    await act(s, s.initiator, fac, "submit");
    await as(app, s, s.qa, (c) => assessChange(c, verifier, { changeId: fac, functionKey: "qa", qmsImpact: "None", deviceImpact: "None", authorityNotification: true, credentials: secret }));
    await act(s, s.qaHead, fac, "approve");
    expect((await as(app, s, s.qa, (c) => getChange(c, fac))).assessments[0]).toMatchObject({ comments: null, authorityNotification: true });
    expect(await withTenant(app, { tenantId: s.tenantId }, (c) => s.gates.evaluate(c, "mgt.change.disposition", { changeId: "00000000-0000-0000-0000-000000000000" }))).toMatchObject({ outcome: "fail" });
    expect(await act(s, s.qaHead, fac, "close", { signature, closureEvidence: "No actions needed" })).toEqual({ ok: true, status: "closed" });
    await expect(as(app, s, s.qaHead, (c) => cancelAction(c, { actionId: extra, reason: "x" }))).rejects.toThrow(/already done/);
  });
});

describe('@req("MGT-REQ-008") register, tasks and isolation', () => {
  it("lists changes and each person's change tasks, and keeps tenants apart", async () => {
    const s = await setupTenant(app, admin);
    const { changeId, number } = await as(app, s, s.initiator, (c) => raiseChange(c, request));
    await act(s, s.initiator, changeId, "submit");
    const tasksOf = (userId: string) => as(app, s, userId, (c) => listMyChangeTasks(c, userId));
    expect((await tasksOf(s.qa)).map((t) => [t.number, t.task, t.detail])).toEqual([[number, "assess", "Quality Assurance"]]);
    expect(await tasksOf(s.qaHead)).toEqual([]);
    await assess(s, s.qa, changeId, "qa");
    await assess(s, s.production, changeId, "production");
    expect((await tasksOf(s.qaHead)).map((t) => t.task)).toEqual(["approve"]);
    await act(s, s.qaHead, changeId, "approve");
    expect((await tasksOf(s.initiator)).map((t) => [t.task, t.detail])).toEqual([["act", "Revise affected SOPs"], ["act", "Train operators"]]);
    const list = await as(app, s, s.outsider, (c) => listChanges(c));
    expect(list).toEqual([expect.objectContaining({ number, status: "implementation", typeName: "Process change", openActions: 2 })]);
    for (const a of (await as(app, s, s.initiator, (c) => getChange(c, changeId))).actions) {
      await as(app, s, s.initiator, (c) => completeAction(c, { actionId: a.actionId, evidence: "done" }));
    }
    expect((await tasksOf(s.qaHead)).map((t) => t.task)).toEqual(["close"]);
    const trail = await as(app, s, s.outsider, (c) => changeAuditTrail(c, changeId));
    expect(trail.map((e) => e.action)).toEqual(expect.arrayContaining(["mgt.change.raised", "mgt.change.assessed", "mgt.action.added", "mgt.action.done"]));
    expect(trail.find((e) => e.action === "mgt.change.raised")?.actorName).toBe("initiator");
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listChanges(c))).toEqual([]);
    await expect(as(app, other, other.initiator, (c) => getChange(c, changeId))).rejects.toThrow(/unknown change/);
  });
});
