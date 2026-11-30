import { withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { actOnRevision } from "../src/actions";
import { createDocument } from "../src/documents";
import { documentStats, listMyTasks } from "../src/dashboard";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

async function sop(s: DocSetup, title: string) {
  const d = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) => createDocument(c, { typeCode: "SOP", title, department: "SCM" }));
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  return d;
}

const act = (s: DocSetup, userId: string, input: Parameters<typeof actOnRevision>[2]) =>
  withTenant(app, { tenantId: s.tenantId, userId }, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));
const tasks = (s: DocSetup, userId: string) =>
  withTenant(app, { tenantId: s.tenantId, userId }, (c: pg.PoolClient) => listMyTasks(c, userId));

describe('@req("DOC-REQ-098") my tasks', () => {
  it("shows each user the revisions waiting for an action they may take", async () => {
    const s = await setupTenant(app, admin);
    const a = await sop(s, "A draft");
    const b = await sop(s, "B in review");
    const c = await sop(s, "C pending approval");
    await act(s, s.author, { revisionId: b.revisionId, action: "submit", signature });
    await act(s, s.author, { revisionId: c.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: c.revisionId, action: "check", signature });

    expect((await tasks(s, s.author)).map((t) => [t.docNumber, t.action])).toEqual([[a.docNumber, "submit"]]);
    expect((await tasks(s, s.checker)).map((t) => [t.docNumber, t.action, t.title])).toEqual([[b.docNumber, "check", "B in review"]]);
    const approverTasks = await tasks(s, s.approver);
    expect(approverTasks).toEqual([
      { revisionId: c.revisionId, docNumber: c.docNumber, title: "C pending approval", revisionNo: 0, status: "pending_approval", action: "approve", since: expect.any(Date) },
    ]);
    expect(await tasks(s, s.outsider)).toEqual([]);
  });

  it("hides tasks that segregation of duties forbids", async () => {
    const s = await setupTenant(app, admin);
    await withTenant(app, { tenantId: s.tenantId }, (c) =>
      c.query(`INSERT INTO kernel.role_permission (tenant_id, role_key, permission)
               VALUES (kernel.current_tenant_id(), 'author', 'doc.revision.check'), (kernel.current_tenant_id(), 'author', 'doc.revision.approve')`),
    );
    const d = await sop(s, "Own work");
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    expect(await tasks(s, s.author)).toEqual([]); // cannot check what they prepared
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    expect(await tasks(s, s.author)).toEqual([]); // cannot approve what they prepared
  });
});

describe('@req("DOC-REQ-044") dashboard counts incl. reviews due and overdue', () => {
  it("counts revisions by status and periodic reviews due soon or overdue", async () => {
    const s = await setupTenant(app, admin);
    const effective = await sop(s, "Effective");
    await act(s, s.author, { revisionId: effective.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: effective.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: effective.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    const later = await sop(s, "Approved for later");
    await act(s, s.author, { revisionId: later.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: later.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: later.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin, 3) });
    await sop(s, "Draft");

    const stats = (days: number) => withTenant(app, { tenantId: s.tenantId }, (c) => documentStats(c, { dueWithinDays: days }));
    expect(await stats(60)).toEqual({ draft: 1, inReview: 0, pendingApproval: 0, approved: 1, effective: 1, reviewDueSoon: 0, reviewOverdue: 0 });
    // Make the effective revision's review due in 10 days, then overdue.
    await admin.query(`UPDATE doc.revision SET revision_due_date = current_date + 10 WHERE id = $1`, [effective.revisionId]);
    expect((await stats(60)).reviewDueSoon).toBe(1);
    expect((await stats(5)).reviewDueSoon).toBe(0);
    await admin.query(`UPDATE doc.revision SET revision_due_date = current_date - 1 WHERE id = $1`, [effective.revisionId]);
    expect(await stats(60)).toMatchObject({ reviewDueSoon: 0, reviewOverdue: 1 });
  });
});
