import { assignRole, dispatchEvents, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { peoSubscriber, reconcileAssignments } from "../src/assign";
import { configureTraining } from "../src/settings";
import { adminPool, appPool, as, DEFAULT_SETTINGS, docEvent, fakeRevision, setupTenant, type PeoSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

const assignees = async (s: PeoSetup, revisionId: string) =>
  (
    await admin.query<{ user_id: string; status: string }>(
      `SELECT user_id, status FROM peo.assignment WHERE tenant_id = $1 AND revision_id = $2 ORDER BY user_id`,
      [s.tenantId, revisionId],
    )
  ).rows;
const sorted = (ids: string[]) => [...ids].sort();
const dueItems = async (s: PeoSetup) =>
  (
    await admin.query(
      `SELECT assignee_user_id, status, title, reminder_days FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'peo.training' ORDER BY assignee_user_id`,
      [s.tenantId],
    )
  ).rows;

describe('@req("PEO-REQ-010") training is assigned from DOC events, once per person', () => {
  it("assigns everyone the matrix names on approval, with a due item, and ignores redelivery", async () => {
    const s = await setupTenant(app, admin);
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    const staff = sorted([s.trainer, s.trainer2, s.alice, s.bob]);
    expect((await assignees(s, rev.revisionId)).map((a) => a.user_id)).toEqual(staff);
    const items = await dueItems(s);
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ status: "open", title: "Training on RGI-SOP-SCM-007 Rev 00", reminder_days: [7, 0] });
    // The effective event for the same revision (and a duplicate approved event) adds nothing.
    await docEvent(app, s, "doc.revision.effective", { ...rev, previousRevisionId: null });
    await docEvent(app, s, "doc.revision.approved", rev);
    expect(await assignees(s, rev.revisionId)).toHaveLength(4);
    const tracked = await admin.query(`SELECT status FROM peo.revision WHERE revision_id = $1`, [rev.revisionId]);
    expect(tracked.rows).toEqual([{ status: "effective" }]);
    const audit = await admin.query(`SELECT after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'peo.training.assigned'`, [s.tenantId]);
    expect(audit.rows.map((r) => sorted(r.after.userIds))).toEqual([staff]);
  });

  it("adds department roles, skips disabled users and revisions that need no training", async () => {
    const s = await setupTenant(app, admin);
    const qc = fakeRevision({ department: "QC" });
    await docEvent(app, s, "doc.revision.approved", qc);
    expect((await assignees(s, qc.revisionId)).map((a) => a.user_id)).toEqual(sorted([s.trainer, s.trainer2, s.alice, s.bob, s.qcAnalyst]));
    const noTraining = fakeRevision({ trainingRequired: false });
    await docEvent(app, s, "doc.revision.approved", noTraining);
    expect(await assignees(s, noTraining.revisionId)).toEqual([]);
    const qm = fakeRevision({ documentTypeCode: "QM", department: null });
    await docEvent(app, s, "doc.revision.effective", { ...qm, previousRevisionId: null });
    expect(await assignees(s, qm.revisionId)).toEqual([]);
  });

  it("with assignOn 'effective' waits for the effective event", async () => {
    const s = await setupTenant(app, admin, { ...DEFAULT_SETTINGS, assignOn: "effective" });
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    expect(await assignees(s, rev.revisionId)).toEqual([]);
    await docEvent(app, s, "doc.revision.effective", { ...rev, previousRevisionId: null });
    expect(await assignees(s, rev.revisionId)).toHaveLength(4);
  });

  it("assigns nothing while training is not configured, and refuses malformed events", async () => {
    const s = await setupTenant(app, admin, null);
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    expect(await assignees(s, rev.revisionId)).toEqual([]);
    await docEvent(app, s, "doc.revision.approved", { revisionId: "not-a-uuid" });
    const failed = await admin.query(`SELECT status FROM kernel.event_delivery WHERE tenant_id = $1 AND status <> 'delivered'`, [s.tenantId]);
    expect(failed.rows).toEqual([{ status: "failed" }]);
  });
});

describe('@req("PEO-REQ-011") reconcile assigns what is missing', () => {
  it("assigns training after a late configuration and to users given a matrix role later; idempotent", async () => {
    const s = await setupTenant(app, admin, null);
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    expect(await reconcileAssignments(app, s.tenantId)).toEqual({ assigned: 0 });
    await as(app, s, s.admin, (c) => configureTraining(c, DEFAULT_SETTINGS));
    expect(await reconcileAssignments(app, s.tenantId)).toEqual({ assigned: 4 });
    await withTenant(app, { tenantId: s.tenantId }, (c) => assignRole(c, { userId: s.outsider, roleKey: "staff", reason: "joined SCM" }));
    expect(await reconcileAssignments(app, s.tenantId)).toEqual({ assigned: 1 });
    expect(await reconcileAssignments(app, s.tenantId)).toEqual({ assigned: 0 });
  });

  it("skips approved revisions when training is assigned on effectivity", async () => {
    const s = await setupTenant(app, admin, { ...DEFAULT_SETTINGS, assignOn: "effective" });
    await docEvent(app, s, "doc.revision.approved", fakeRevision());
    expect(await reconcileAssignments(app, s.tenantId)).toEqual({ assigned: 0 });
  });
});

describe('@req("PEO-REQ-012") superseded and obsolete revisions', () => {
  it("cancels open assignments and their due items, keeps completed ones, and closes the revision", async () => {
    const s = await setupTenant(app, admin);
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    await admin.query(`UPDATE peo.assignment SET status = 'completed' WHERE revision_id = $1 AND user_id = $2`, [rev.revisionId, s.alice]);
    await docEvent(app, s, "doc.revision.superseded", { documentId: rev.documentId, revisionId: rev.revisionId, supersededByRevisionId: fakeRevision().revisionId });
    const rows = await assignees(s, rev.revisionId);
    expect(rows.filter((r) => r.status === "completed").map((r) => r.user_id)).toEqual([s.alice]);
    expect(rows.filter((r) => r.status === "cancelled")).toHaveLength(3);
    expect((await dueItems(s)).filter((i) => i.status === "cancelled")).toHaveLength(3);
    // A later "approved" redelivery never reopens it; obsoleting an unknown revision is harmless.
    await docEvent(app, s, "doc.revision.approved", rev);
    expect((await admin.query(`SELECT status FROM peo.revision WHERE revision_id = $1`, [rev.revisionId])).rows).toEqual([{ status: "closed" }]);
    expect(await reconcileAssignments(app, s.tenantId)).toEqual({ assigned: 0 });
    await docEvent(app, s, "doc.revision.obsoleted", { documentId: rev.documentId, revisionId: fakeRevision().revisionId, reason: "x" });
    const delivered = await admin.query(`SELECT count(*)::int AS n FROM kernel.event_delivery WHERE tenant_id = $1 AND status = 'delivered'`, [s.tenantId]);
    expect(delivered.rows[0].n).toBe(4);
  });
});

describe('@req("PEO-REQ-050") assignments are tenant-isolated', () => {
  it("never assigns or shows another tenant's users", async () => {
    const a = await setupTenant(app, admin);
    const b = await setupTenant(app, admin);
    const rev = fakeRevision();
    await docEvent(app, a, "doc.revision.approved", rev);
    await dispatchEvents(app, b.tenantId, [peoSubscriber]);
    expect(await as(app, b, undefined, async (c) => (await c.query(`SELECT * FROM peo.assignment`)).rows)).toEqual([]);
    expect(await as(app, a, undefined, async (c) => (await c.query(`SELECT * FROM peo.assignment`)).rows)).toHaveLength(4);
  });
});
