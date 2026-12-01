import { assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { reassignOwner, setRoleScope, viewRevision } from "../src/access";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { listMyTasks } from "../src/dashboard";
import { createDocument, startRevision } from "../src/documents";
import { completePeriodicReview } from "../src/periodic-review";
import { saveSection, setRevisionLinks } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

async function sop(s: DocSetup, department = "SCM", author = s.author) {
  const d = await as(s, author, (c) => createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department }));
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await as(s, author, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  return d;
}

async function effective(s: DocSetup, department = "SCM") {
  const d = await sop(s, department);
  await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
  await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
  await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
  return d;
}

/** A user holding one role with the given permissions. */
async function userWith(s: DocSetup, key: string, permissions: string[]) {
  return as(s, undefined, async (c) => {
    await defineRole(c, { key, name: key, permissions });
    const id = await createUser(c, { email: `${key}@x.example`, displayName: key });
    await assignRole(c, { userId: id, roleKey: key, reason: "test" });
    return id;
  });
}

describe('@req("DOC-REQ-050") only the current effective revision is open to everyone', () => {
  it("lets everyone read the effective revision, workflow participants the open draft, and only permitted users old revisions", async () => {
    const s = await setupTenant(app, admin);
    const d = await effective(s);
    const historian = await userWith(s, "historian", ["doc.revision.view_superseded"]);
    expect((await as(s, s.outsider, (c) => viewRevision(c, d.revisionId))).status).toBe("effective");
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Update" }));
    await expect(as(s, s.outsider, (c) => viewRevision(c, next.revisionId))).rejects.toThrow(/only people in its approval workflow/);
    expect((await as(s, s.checker, (c) => viewRevision(c, next.revisionId))).status).toBe("draft");
    await act(s, s.author, { revisionId: next.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: next.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: next.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    await expect(as(s, s.outsider, (c) => viewRevision(c, d.revisionId))).rejects.toThrow(/permission denied: doc.revision.view_superseded/);
    await expect(as(s, s.author, (c) => viewRevision(c, d.revisionId))).rejects.toThrow(/view_superseded/);
    expect((await as(s, historian, (c) => viewRevision(c, d.revisionId))).status).toBe("superseded");
    await expect(as(s, undefined, (c) => viewRevision(c, d.revisionId))).rejects.toThrow(/no signed-in user/);
  });
});

describe('@req("DOC-REQ-092") permissions per document type and department', () => {
  it("limits a scoped role to its document types and departments everywhere; unscoped roles stay global", async () => {
    const s = await setupTenant(app, admin);
    const qaAuthor = await userWith(s, "qa_author", ["doc.document.create", "doc.revision.author"]);
    const qaChecker = await userWith(s, "qa_checker", ["doc.revision.check"]);
    await as(s, s.docAdmin, (c) => setRoleScope(c, { roleKey: "qa_author", scopes: [{ typeCode: "SOP", department: "QA" }] }));
    await as(s, s.docAdmin, (c) => setRoleScope(c, { roleKey: "qa_checker", scopes: [{ typeCode: "*", department: "QA" }] }));

    // Create and author only inside the scope.
    await expect(as(s, qaAuthor, (c) => createDocument(c, { typeCode: "SOP", title: "X", department: "SCM" }))).rejects.toThrow(/not for SOP \/ SCM/);
    const qaDoc = await sop(s, "QA", qaAuthor);
    const scmDoc = await sop(s, "SCM");
    await expect(as(s, qaAuthor, (c) => saveSection(c, { revisionId: scmDoc.revisionId, sectionKey: "scope", content: "x", expectedLockVersion: 13 }))).rejects.toThrow(/not for SOP \/ SCM/);
    await expect(as(s, qaAuthor, (c) => setRevisionLinks(c, { revisionId: scmDoc.revisionId, links: [] }))).rejects.toThrow(/not for SOP \/ SCM/);
    await expect(as(s, qaAuthor, (c) => createDocument(c, { typeCode: "QM", title: "Manual" }))).rejects.toThrow(/not for QM/);

    // Checking: the QA checker sees and checks only QA documents; the unscoped checker sees both.
    await act(s, qaAuthor, { revisionId: qaDoc.revisionId, action: "submit", signature });
    await act(s, s.author, { revisionId: scmDoc.revisionId, action: "submit", signature });
    expect((await as(s, qaChecker, (c) => listMyTasks(c, qaChecker))).map((t) => t.docNumber)).toEqual([qaDoc.docNumber]);
    expect((await as(s, s.checker, (c) => listMyTasks(c, s.checker))).map((t) => t.docNumber).sort()).toEqual([qaDoc.docNumber, scmDoc.docNumber].sort());
    expect(await act(s, qaChecker, { revisionId: scmDoc.revisionId, action: "check", signature })).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, qaChecker, { revisionId: qaDoc.revisionId, action: "check", signature })).toMatchObject({ ok: true });
    // Approval requests go only to people who may act on that document.
    const asked = await admin.query(`SELECT DISTINCT user_id FROM kernel.notification WHERE tenant_id = $1 AND title LIKE $2`, [s.tenantId, `%check ${scmDoc.docNumber}%`]);
    expect(asked.rows.map((r) => r.user_id)).toEqual([s.checker]);

    // Removing the scope makes the role global again; admin only; unknown roles refused.
    await as(s, s.docAdmin, (c) => setRoleScope(c, { roleKey: "qa_author", scopes: [] }));
    expect(await as(s, qaAuthor, (c) => createDocument(c, { typeCode: "SOP", title: "Now allowed", department: "SCM" }))).toMatchObject({ docNumber: expect.stringMatching(/SCM/) });
    await expect(as(s, s.author, (c) => setRoleScope(c, { roleKey: "qa_author", scopes: [] }))).rejects.toThrow(/doc.admin/);
    await expect(as(s, s.docAdmin, (c) => setRoleScope(c, { roleKey: "ghost", scopes: [] }))).rejects.toThrow(/unknown role ghost/);
    const audit = await admin.query(`SELECT count(*)::int AS n FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'doc.role_scope.set'`, [s.tenantId]);
    expect(audit.rows[0].n).toBe(3);
  });

  it("scopes periodic reviews and old-revision access too", async () => {
    const s = await setupTenant(app, admin);
    const d = await effective(s, "SCM");
    const qaReviewer = await userWith(s, "qa_reviewer", ["doc.revision.review"]);
    await as(s, s.docAdmin, (c) => setRoleScope(c, { roleKey: "qa_reviewer", scopes: [{ typeCode: "SOP", department: "QA" }] }));
    await expect(as(s, qaReviewer, (c) => completePeriodicReview(c, verifier, { revisionId: d.revisionId, outcome: "no_change", credentials: { password: "secret" } }))).rejects.toThrow(/not for SOP \/ SCM/);
  });
});

describe('@req("DOC-REQ-095") document ownership can be reassigned', () => {
  it("moves the document and its open periodic review to the new owner, audited, without touching signatures", async () => {
    const s = await setupTenant(app, admin);
    const d = await effective(s);
    const signaturesBefore = await admin.query(`SELECT id, user_id, meaning FROM kernel.signature WHERE tenant_id = $1 ORDER BY id`, [s.tenantId]);
    await as(s, s.docAdmin, (c) => reassignOwner(c, { documentId: d.documentId, newOwnerUserId: s.checker, reason: "Asha left the company" }));
    const doc = await admin.query(`SELECT owner_user_id FROM doc.document WHERE id = $1`, [d.documentId]);
    expect(doc.rows[0].owner_user_id).toBe(s.checker);
    const due = await admin.query(`SELECT assignee_user_id FROM kernel.due_item WHERE record_id = $1 AND status = 'open'`, [d.revisionId]);
    expect(due.rows).toEqual([{ assignee_user_id: s.checker }]);
    const audit = await admin.query(`SELECT before, after, reason FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'doc.document.owner_changed'`, [s.tenantId]);
    expect(audit.rows).toEqual([{ before: { ownerUserId: s.author }, after: { ownerUserId: s.checker }, reason: "Asha left the company" }]);
    expect((await admin.query(`SELECT id, user_id, meaning FROM kernel.signature WHERE tenant_id = $1 ORDER BY id`, [s.tenantId])).rows).toEqual(signaturesBefore.rows);
  });

  it("refuses inactive or unknown owners, missing reasons, unknown documents and non-admins", async () => {
    const s = await setupTenant(app, admin);
    const d = await sop(s);
    await admin.query(`UPDATE kernel.app_user SET status = 'disabled' WHERE id = $1`, [s.reviewer]);
    const go = (userId: string, input: Parameters<typeof reassignOwner>[1]) => as(s, userId, (c) => reassignOwner(c, input));
    await expect(go(s.docAdmin, { documentId: d.documentId, newOwnerUserId: s.reviewer, reason: "x" })).rejects.toThrow(/active user/);
    await expect(go(s.docAdmin, { documentId: d.documentId, newOwnerUserId: "00000000-0000-0000-0000-000000000000", reason: "x" })).rejects.toThrow(/active user/);
    await expect(go(s.docAdmin, { documentId: d.documentId, newOwnerUserId: s.checker, reason: " " })).rejects.toThrow(/reason/);
    await expect(go(s.docAdmin, { documentId: "00000000-0000-0000-0000-000000000000", newOwnerUserId: s.checker, reason: "x" })).rejects.toThrow(/unknown document/);
    await expect(go(s.author, { documentId: d.documentId, newOwnerUserId: s.checker, reason: "x" })).rejects.toThrow(/doc.admin/);
    // A draft-only document has no open review: reassigning still works.
    await go(s.docAdmin, { documentId: d.documentId, newOwnerUserId: s.checker, reason: "Handover" });
  });
});
