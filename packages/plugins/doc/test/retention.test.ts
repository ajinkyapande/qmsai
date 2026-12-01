import { withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { viewRevision } from "../src/access";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, startRevision } from "../src/documents";
import { disposeRevision, listRetention, retentionClasses, setRetentionClass } from "../src/retention";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));
const secret = { password: "secret" };

async function approve(s: DocSetup, revisionId: string) {
  await act(s, s.author, { revisionId, action: "submit", signature });
  await act(s, s.checker, { revisionId, action: "check", signature });
  await act(s, s.approver, { revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
}

/** An SOP with Rev 00 superseded by Rev 01. */
async function supersededSop(s: DocSetup) {
  const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department: "QA" }));
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await as(s, s.author, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  await approve(s, d.revisionId);
  const next = await as(s, s.author, (c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Update" }));
  await approve(s, next.revisionId);
  return { ...d, nextRevisionId: next.revisionId };
}

const row = async (revisionId: string) =>
  (await admin.query(`SELECT to_char(ended_on, 'YYYY-MM-DD') AS ended_on, to_char(retain_until, 'YYYY-MM-DD') AS retain_until, disposed_at FROM doc.revision WHERE id = $1`, [revisionId])).rows[0];

describe('@req("DOC-REQ-080") retention classes per document type', () => {
  it("are signed and audited, versioned, and computed into every revision that is no longer current", async () => {
    const s = await setupTenant(app, admin);
    const d = await supersededSop(s);
    const today = await dbDate(admin);
    // Without a class the revision is kept indefinitely.
    expect(await row(d.revisionId)).toEqual({ ended_on: today, retain_until: null, disposed_at: null });
    await as(s, s.docAdmin, (c) => setRetentionClass(c, verifier, { typeCode: "SOP", anchor: "superseded", periodYears: 5, reason: "QM p50", credentials: secret }));
    const plus5 = `${Number(today.slice(0, 4)) + 5}${today.slice(4)}`;
    expect((await row(d.revisionId)).retain_until).toBe(plus5);
    // A new version of the class recalculates; history is kept.
    await as(s, s.docAdmin, (c) => setRetentionClass(c, verifier, { typeCode: "SOP", anchor: "effective", periodYears: 7, reason: "Device lifetime 5 y + 2 y", credentials: secret }));
    expect((await row(d.revisionId)).retain_until).toBe(`${Number(today.slice(0, 4)) + 7}${today.slice(4)}`);
    expect(await as(s, s.outsider, (c) => retentionClasses(c))).toEqual([
      { typeCode: "SOP", version: 2, anchor: "effective", periodYears: 7, reason: "Device lifetime 5 y + 2 y", setBy: "controller@x.example", setAt: expect.any(Date) },
    ]);
    const sig = await admin.query(`SELECT meaning, reason FROM kernel.signature WHERE tenant_id = $1 AND record_type = 'doc.retention_class' ORDER BY signed_at`, [s.tenantId]);
    expect(sig.rows).toEqual([
      { meaning: "Retention rule approved", reason: "QM p50" },
      { meaning: "Retention rule approved", reason: "Device lifetime 5 y + 2 y" },
    ]);
    // The effective revision is not affected until it stops being current.
    expect((await row(d.nextRevisionId)).retain_until).toBeNull();
  });

  it("refuses unknown types, bad periods, wrong passwords and non-admins", async () => {
    const s = await setupTenant(app, admin);
    const set = (userId: string, input: Partial<Parameters<typeof setRetentionClass>[2]>) =>
      as(s, userId, (c) => setRetentionClass(c, verifier, { typeCode: "SOP", anchor: "superseded", periodYears: 5, reason: "x", credentials: secret, ...input }));
    await expect(set(s.docAdmin, { typeCode: "NOPE" })).rejects.toThrow(/unknown document type/);
    await expect(set(s.docAdmin, { periodYears: 0 })).rejects.toThrow();
    await expect(set(s.docAdmin, { reason: " " })).rejects.toThrow(/reason/);
    await expect(set(s.docAdmin, { credentials: { password: "bad" } })).rejects.toThrow(/e-signature rejected/);
    await expect(set(s.author, {})).rejects.toThrow(/doc.admin/);
  });
});

describe('@req("DOC-REQ-081") old revisions are kept until their retain-until date', () => {
  it("never deletes revisions, and disposes only after the date with a signed record", async () => {
    const s = await setupTenant(app, admin);
    const d = await supersededSop(s);
    await expect(admin.query(`DELETE FROM doc.revision WHERE id = $1`, [d.revisionId])).rejects.toThrow(/never deleted/);
    const dispose = (revisionId: string, userId = s.docAdmin, credentials = secret) =>
      as(s, userId, (c) => disposeRevision(c, verifier, { revisionId, reason: "Retention period ended", credentials }));
    await expect(dispose(d.revisionId)).rejects.toThrow(/no retention rule/);
    await as(s, s.docAdmin, (c) => setRetentionClass(c, verifier, { typeCode: "SOP", anchor: "superseded", periodYears: 1, reason: "test", credentials: secret }));
    await expect(dispose(d.revisionId)).rejects.toThrow(/kept until/);
    await expect(dispose(d.nextRevisionId)).rejects.toThrow(/current/);
    // Time passes: the retention period is over.
    await admin.query(`UPDATE doc.revision SET retain_until = current_date - 1 WHERE id = $1`, [d.revisionId]);
    expect((await as(s, s.docAdmin, (c) => listRetention(c))).map((r) => [r.revisionId, r.dueForDisposition])).toEqual([[d.revisionId, true]]);
    await expect(dispose(d.revisionId, s.author)).rejects.toThrow(/doc.admin/);
    await expect(dispose(d.revisionId, s.docAdmin, { password: "bad" })).rejects.toThrow(/e-signature rejected/);
    await dispose(d.revisionId);
    expect((await row(d.revisionId)).disposed_at).not.toBeNull();
    const rec = await admin.query(`SELECT reason FROM doc.disposition WHERE revision_id = $1`, [d.revisionId]);
    expect(rec.rows).toEqual([{ reason: "Retention period ended" }]);
    await expect(admin.query(`DELETE FROM doc.disposition WHERE revision_id = $1`, [d.revisionId])).rejects.toThrow();
    await expect(dispose(d.revisionId)).rejects.toThrow(/already disposed/);
    await expect(as(s, s.docAdmin, (c) => viewRevision(c, d.revisionId))).rejects.toThrow(/disposed/);
    expect(await as(s, s.docAdmin, (c) => listRetention(c))).toEqual([]);
    await expect(dispose("00000000-0000-0000-0000-000000000000")).rejects.toThrow(/unknown revision/);
  });
});
