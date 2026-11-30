import { contentHash, withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { actOnRevision, computeRevisionDueDate } from "../src/actions";
import { listMyTasks } from "../src/dashboard";
import { createDocument, getRevision, revisionSignedContent, startRevision } from "../src/documents";
import { completePeriodicReview, configurePeriodicReview } from "../src/periodic-review";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);

async function effectiveSop(s: DocSetup, title = "Vendor Evaluation") {
  const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title, department: "SCM" }));
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await as(s, s.author, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  const act = (userId: string, input: Parameters<typeof actOnRevision>[2]) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));
  await act(s.author, { revisionId: d.revisionId, action: "submit", signature });
  await act(s.checker, { revisionId: d.revisionId, action: "check", signature });
  await act(s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
  return d;
}

const review = (s: DocSetup, input: Parameters<typeof completePeriodicReview>[2], userId?: string) =>
  as(s, userId ?? s.reviewer, (c) => completePeriodicReview(c, verifier, input));

const dueItems = async (s: DocSetup) =>
  (
    await admin.query(
      `SELECT record_id, status, to_char(due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS due, reminder_days, assignee_user_id,
              escalate_to_permission, round(extract(epoch FROM (escalate_at - due_at)) / 86400)::int AS escalate_days
       FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'doc.periodic_review' ORDER BY created_at`,
      [s.tenantId],
    )
  ).rows;

describe('@req("DOC-REQ-042") @req("DOC-REQ-043") periodic review configuration', () => {
  it("stores the no-change mode, reminders and escalation, and refuses bad settings or missing permission", async () => {
    const s = await setupTenant(app, admin);
    await as(s, s.docAdmin, (c) =>
      configurePeriodicReview(c, { noChangeMode: "renew_due_date", reminderDays: [60, 30], escalateAfterDays: 7, escalateToPermission: "doc.admin" }),
    );
    const { rows } = await admin.query(
      `SELECT periodic_no_change_mode, review_reminder_days, review_escalate_after_days, review_escalate_permission FROM doc.settings WHERE tenant_id = $1`,
      [s.tenantId],
    );
    expect(rows[0]).toEqual({ periodic_no_change_mode: "renew_due_date", review_reminder_days: [60, 30], review_escalate_after_days: 7, review_escalate_permission: "doc.admin" });
    await expect(
      as(s, s.docAdmin, (c) => configurePeriodicReview(c, { noChangeMode: "new_revision", reminderDays: [30], escalateAfterDays: 3 })),
    ).rejects.toThrow(/escalate/);
    await expect(as(s, s.author, (c) => configurePeriodicReview(c, { noChangeMode: "new_revision", reminderDays: [] }))).rejects.toThrow(
      /permission denied: doc.admin/,
    );
  });
});

describe('@req("DOC-REQ-042") configuration needs DOC installed', () => {
  it("refuses to configure periodic review before DOC is installed", async () => {
    const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`);
    const tenantId = rows[0]!.id;
    const { createUser, defineRole, assignRole } = await import("@qms/kernel");
    const userId = await withTenant(app, { tenantId }, async (c) => {
      await defineRole(c, { key: "a", name: "A", permissions: ["doc.admin"] });
      const id = await createUser(c, { email: "a@x.example", displayName: "A" });
      await assignRole(c, { userId: id, roleKey: "a", reason: "x" });
      return id;
    });
    await expect(
      withTenant(app, { tenantId, userId }, (c) => configurePeriodicReview(c, { noChangeMode: "new_revision", reminderDays: [30] })),
    ).rejects.toThrow(/DOC is not installed/);
  });
});

describe('@req("DOC-REQ-043") review due dates follow the effective revision', () => {
  it("schedules the review for the owner on the revision-due date with reminders and escalation, and moves it to the next revision", async () => {
    const s = await setupTenant(app, admin, { periodicReview: { noChangeMode: "new_revision", reminderDays: [30, 15, 0], escalateAfterDays: 5, escalateToPermission: "doc.admin" } });
    const d = await effectiveSop(s);
    const rev = await as(s, undefined, (c) => getRevision(c, d.revisionId));
    expect(await dueItems(s)).toEqual([
      { record_id: d.revisionId, status: "open", due: rev.revisionDueDate, reminder_days: [30, 15, 0], assignee_user_id: s.author, escalate_to_permission: "doc.admin", escalate_days: 5 },
    ]);
    // A new revision supersedes the old one: its review item is cancelled and a new one is scheduled.
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Update" }));
    const act = (userId: string, input: Parameters<typeof actOnRevision>[2]) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));
    await act(s.author, { revisionId: next.revisionId, action: "submit", signature });
    await act(s.checker, { revisionId: next.revisionId, action: "check", signature });
    await act(s.approver, { revisionId: next.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    expect((await dueItems(s)).map((i) => [i.record_id, i.status, i.escalate_days])).toEqual([
      [d.revisionId, "cancelled", 5],
      [next.revisionId, "open", 5],
    ]);
    // Withdrawing the effective revision cancels its review.
    await act(s.approver, { revisionId: next.revisionId, action: "withdraw", signature, reason: "No longer needed" });
    expect((await dueItems(s)).map((i) => i.status)).toEqual(["cancelled", "cancelled"]);
  });

  it("schedules without escalation when none is configured", async () => {
    const s = await setupTenant(app, admin);
    await effectiveSop(s);
    expect((await dueItems(s)).map((i) => [i.status, i.escalate_to_permission, i.escalate_days])).toEqual([["open", null, null]]);
  });
});

describe('@req("DOC-REQ-041") periodic review is a signed step on the effective revision', () => {
  it("records a signed 'no change' review bound to the revision content and closes the due item", async () => {
    const s = await setupTenant(app, admin);
    const d = await effectiveSop(s);
    const result = await review(s, { revisionId: d.revisionId, outcome: "no_change", credentials: { password: "secret" } });
    expect(result).toMatchObject({ ok: true, outcome: "no_change" });
    const content = await as(s, undefined, (c) => revisionSignedContent(c, d.revisionId));
    const sig = await admin.query(
      `SELECT meaning, user_id, content_hash FROM kernel.signature WHERE tenant_id = $1 AND meaning LIKE 'Reviewed%'`,
      [s.tenantId],
    );
    expect(sig.rows).toEqual([{ meaning: "Reviewed — no change required", user_id: s.reviewer, content_hash: contentHash(content) }]);
    const recorded = await admin.query(`SELECT outcome, reviewer_user_id, comment FROM doc.periodic_review WHERE revision_id = $1`, [d.revisionId]);
    expect(recorded.rows).toEqual([{ outcome: "no_change", reviewer_user_id: s.reviewer, comment: null }]);
    expect((await dueItems(s))[0]?.status).toBe("done");
    const ev = await admin.query(`SELECT payload FROM kernel.outbox WHERE tenant_id = $1 AND type = 'doc.periodic_review.completed'`, [s.tenantId]);
    expect(ev.rows[0].payload).toMatchObject({ revisionId: d.revisionId, outcome: "no_change" });
  });

  it("refuses non-effective revisions, wrong passwords, missing comments, users without permission and unconfigured tenants", async () => {
    const s = await setupTenant(app, admin);
    const d = await effectiveSop(s);
    const draft = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Draft", department: "SCM" }));
    expect(await review(s, { revisionId: draft.revisionId, outcome: "no_change", credentials: { password: "secret" } })).toMatchObject({ ok: false, code: "not_effective" });
    expect(await review(s, { revisionId: d.revisionId, outcome: "no_change", credentials: { password: "bad" } })).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await review(s, { revisionId: d.revisionId, outcome: "revision_needed", credentials: { password: "secret" } })).toMatchObject({ ok: false, code: "comment_required" });
    await expect(review(s, { revisionId: d.revisionId, outcome: "no_change", credentials: { password: "secret" } }, s.author)).rejects.toThrow(/permission denied: doc.revision.review/);
    const unconfigured = await setupTenant(app, admin, { periodicReview: null });
    const u = await effectiveSop(unconfigured);
    await expect(
      review(unconfigured, { revisionId: u.revisionId, outcome: "no_change", credentials: { password: "secret" } }),
    ).rejects.toThrow(/periodic review is not configured/);
  });
});

describe('@req("DOC-REQ-042") "no change" follows the tenant setting', () => {
  it("new_revision: opens a 'No change, periodic revision' draft that must go through approval", async () => {
    const s = await setupTenant(app, admin);
    const d = await effectiveSop(s);
    const result = await review(s, { revisionId: d.revisionId, outcome: "no_change", credentials: { password: "secret" } });
    if (!result.ok) throw new Error("expected success");
    expect(result.newRevisionId).toBeDefined();
    const draft = await as(s, undefined, (c) => getRevision(c, result.newRevisionId as string));
    expect(draft).toMatchObject({ revisionNo: 1, status: "draft", changeType: "periodic_no_change", reason: "No change, periodic revision" });
  });

  it("renew_due_date: keeps the revision, renews its due date from today and reschedules the review", async () => {
    const s = await setupTenant(app, admin, { periodicReview: { noChangeMode: "renew_due_date", reminderDays: [30] } });
    const d = await effectiveSop(s);
    await admin.query(`UPDATE doc.revision SET revision_due_date = current_date + 3 WHERE id = $1`, [d.revisionId]);
    const result = await review(s, { revisionId: d.revisionId, outcome: "no_change", credentials: { password: "secret" } });
    const today = await dbDate(admin);
    expect(result).toEqual({ ok: true, outcome: "no_change", nextDueDate: computeRevisionDueDate(today, 24, 1) });
    const rev = await as(s, undefined, (c) => getRevision(c, d.revisionId));
    expect(rev).toMatchObject({ status: "effective", revisionDueDate: computeRevisionDueDate(today, 24, 1) });
    // The completed review item stays as history; a new open item carries the renewed date.
    const items = await dueItems(s);
    expect(items.map((i) => i.status)).toEqual(["done", "open"]);
    expect(items[1]?.due).toBe(computeRevisionDueDate(today, 24, 1));
  });

  it("revision_needed: opens a substantive draft with the reviewer's comment as reason", async () => {
    const s = await setupTenant(app, admin);
    const d = await effectiveSop(s);
    const result = await review(s, { revisionId: d.revisionId, outcome: "revision_needed", comment: "Add ABC classification criteria", credentials: { password: "secret" } });
    if (!result.ok) throw new Error("expected success");
    const draft = await as(s, undefined, (c) => getRevision(c, result.newRevisionId as string));
    expect(draft).toMatchObject({ changeType: "substantive", reason: "Add ABC classification criteria", status: "draft" });
  });
});

describe('@req("DOC-REQ-098") review tasks on the dashboard', () => {
  it("shows effective revisions due for review within 30 days (or overdue) to reviewers", async () => {
    const s = await setupTenant(app, admin);
    const d = await effectiveSop(s);
    expect(await as(s, s.reviewer, (c) => listMyTasks(c, s.reviewer))).toEqual([]);
    await admin.query(`UPDATE doc.revision SET revision_due_date = current_date + 10 WHERE id = $1`, [d.revisionId]);
    expect((await as(s, s.reviewer, (c) => listMyTasks(c, s.reviewer))).map((t) => [t.docNumber, t.status, t.action])).toEqual([
      [d.docNumber, "effective", "review"],
    ]);
  });
});
