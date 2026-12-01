import { assignRole, createUser, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, getRevision, saveSection } from "../src/index";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

async function newDraft(s: DocSetup) {
  const d = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
    createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department: "SCM" }),
  );
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  return d;
}

const act = (s: DocSetup, userId: string, input: RevisionActionInput) =>
  withTenant(app, { tenantId: s.tenantId, userId }, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

/** Notifications created since `after` (exclusive), as [recipient, kind, title]. */
async function inbox(s: DocSetup) {
  const { rows } = await admin.query<{ user_id: string; kind: string; title: string; link: string }>(
    `SELECT user_id, kind, title, link FROM kernel.notification WHERE tenant_id = $1 AND kind LIKE 'doc.%' ORDER BY created_at, user_id`,
    [s.tenantId],
  );
  return rows;
}

describe('@req("DOC-REQ-100") approval requests and decisions notify the right people', () => {
  it("asks checkers, then approvers, and tells the author and checker about the approval; never the actor", async () => {
    const s = await setupTenant(app, admin);
    // A second checker who also authors: never asked to check their own work; a disabled checker gets nothing.
    const extra = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
      const checker2 = await createUser(c, { email: "checker2@x.example", displayName: "Checker 2" });
      await assignRole(c, { userId: checker2, roleKey: "checker", reason: "x" });
      const gone = await createUser(c, { email: "gone@x.example", displayName: "Gone" });
      await assignRole(c, { userId: gone, roleKey: "checker", reason: "x" });
      await c.query(`UPDATE kernel.app_user SET status = 'disabled' WHERE id = $1`, [gone]);
      return { checker2 };
    });
    const d = await newDraft(s);
    const link = `/documents/${d.revisionId}`;
    const rev = `${d.docNumber} Rev 00`;
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    expect((await inbox(s)).map((n) => [n.user_id, n.kind, n.title, n.link]).sort()).toEqual(
      [
        [s.checker, "doc.approval_request", `Approval request: please check ${rev}`, link],
        [extra.checker2, "doc.approval_request", `Approval request: please check ${rev}`, link],
      ].sort(),
    );
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    expect((await inbox(s)).slice(2).map((n) => [n.user_id, n.title])).toEqual([[s.approver, `Approval request: please approve ${rev}`]]);
    const today = await dbDate(admin);
    await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: today });
    expect((await inbox(s)).slice(3).map((n) => [n.user_id, n.kind, n.title]).sort()).toEqual(
      [
        [s.author, "doc.approved", `Approved: ${rev}, effective ${today}`],
        [s.checker, "doc.approved", `Approved: ${rev}, effective ${today}`],
      ].sort(),
    );
    // Titles carry only number and revision (KER-REQ-176): never the document title.
    expect((await inbox(s)).every((n) => !n.title.includes("Vendor Evaluation"))).toBe(true);
  });

  it("tells the author when the revision is returned, rejected or withdrawn", async () => {
    const s = await setupTenant(app, admin);
    const d = await newDraft(s);
    const rev = `${d.docNumber} Rev 00`;
    const titlesFor = async (userId: string) => (await inbox(s)).filter((n) => n.user_id === userId).map((n) => n.title);
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: d.revisionId, action: "return", signature, reason: "Fix scope" });
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: d.revisionId, action: "reject", signature, reason: "Not yet" });
    expect(await titlesFor(s.author)).toEqual([`Returned for changes: ${rev}`, `Rejected: ${rev}`]);
    // A second submit asks the checker again (a new request, not swallowed as a duplicate).
    expect((await titlesFor(s.checker)).filter((t) => t.startsWith("Approval request"))).toHaveLength(2);
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin, 5) });
    expect((await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, d.revisionId))).status).toBe("approved");
    await act(s, s.approver, { revisionId: d.revisionId, action: "withdraw", signature, reason: "Replaced" });
    expect((await titlesFor(s.author)).at(-1)).toBe(`Withdrawn: ${rev}`);
    // Refused actions notify nobody.
    const before = (await inbox(s)).length;
    expect(await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature })).toMatchObject({ ok: false });
    expect(await inbox(s)).toHaveLength(before);
  });
});
