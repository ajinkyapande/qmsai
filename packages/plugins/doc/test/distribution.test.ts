import { assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, startRevision } from "../src/documents";
import {
  acknowledgeRevision,
  acknowledgementRecord,
  configureReadAcknowledgement,
  getDistribution,
  listMyAcknowledgements,
  setDistribution,
} from "../src/distribution";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

async function setup(mode: "off" | "all" | "when_no_training" | null = "all") {
  const s = await setupTenant(app, admin);
  const staff = await as(s, undefined, async (c) => {
    await defineRole(c, { key: "production", name: "Production", permissions: [] });
    const mk = async (email: string, role?: string) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "x" });
      return id;
    };
    return { op1: await mk("op1@x.example", "production"), op2: await mk("op2@x.example", "production"), visitor: await mk("visitor@x.example") };
  });
  if (mode !== null) await as(s, s.docAdmin, (c) => configureReadAcknowledgement(c, { mode }));
  return { ...s, ...staff };
}

async function draft(s: DocSetup) {
  const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Cleanroom Gowning", department: "QA" }));
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await as(s, s.author, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  return d;
}

async function approve(s: DocSetup, revisionId: string) {
  await act(s, s.author, { revisionId, action: "submit", signature });
  await act(s, s.checker, { revisionId, action: "check", signature });
  await act(s, s.approver, { revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
}

const notes = async (s: DocSetup, kind: string) =>
  (await admin.query<{ user_id: string; title: string }>(`SELECT user_id, title FROM kernel.notification WHERE tenant_id = $1 AND kind = $2 ORDER BY user_id`, [s.tenantId, kind])).rows;

describe('@req("DOC-REQ-051") distribution lists', () => {
  it("keeps a list of roles and named users, and notifies them when a revision becomes effective", async () => {
    const s = await setup();
    const d = await draft(s);
    await as(s, s.author, (c) => setDistribution(c, { documentId: d.documentId, roleKeys: ["production"], userIds: [s.reviewer, s.op1] }));
    expect(await as(s, s.outsider, (c) => getDistribution(c, d.documentId))).toEqual({ roleKeys: ["production"], userIds: [s.reviewer, s.op1].sort() });
    expect(await notes(s, "doc.distributed")).toEqual([]);
    await approve(s, d.revisionId);
    const sent = await notes(s, "doc.distributed");
    expect(sent.map((n) => n.user_id).sort()).toEqual([s.op1, s.op2, s.reviewer].sort());
    expect(sent[0]?.title).toBe(`New effective revision: ${d.docNumber} Rev 00, please read and confirm`);
    const audit = await admin.query(`SELECT after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'doc.distribution.set'`, [s.tenantId]);
    expect(audit.rows[0].after).toEqual({ roleKeys: ["production"], userIds: [s.reviewer, s.op1].sort() });
  });

  it("refuses unknown roles, inactive users, unknown documents and people who may not edit the document", async () => {
    const s = await setup();
    const d = await draft(s);
    await admin.query(`UPDATE kernel.app_user SET status = 'disabled' WHERE id = $1`, [s.op2]);
    const set = (userId: string, input: Parameters<typeof setDistribution>[1]) => as(s, userId, (c) => setDistribution(c, input));
    await expect(set(s.author, { documentId: d.documentId, roleKeys: ["ghost"], userIds: [] })).rejects.toThrow(/unknown role ghost/);
    await expect(set(s.author, { documentId: d.documentId, roleKeys: [], userIds: [s.op2] })).rejects.toThrow(/active users/);
    await expect(set(s.author, { documentId: "00000000-0000-0000-0000-000000000000", roleKeys: [], userIds: [] })).rejects.toThrow(/unknown document/);
    await expect(set(s.op1, { documentId: d.documentId, roleKeys: [], userIds: [] })).rejects.toThrow(/permission denied/);
    // Document controllers may maintain any list.
    await set(s.docAdmin, { documentId: d.documentId, roleKeys: [], userIds: [s.op1] });
    expect((await as(s, s.op1, (c) => getDistribution(c, d.documentId))).userIds).toEqual([s.op1]);
  });
});

describe('@req("DOC-REQ-052") read and understood', () => {
  it("asks everyone on the list to confirm, records who confirmed when, and cancels open requests when superseded", async () => {
    const s = await setup("all");
    const d = await draft(s);
    await as(s, s.author, (c) => setDistribution(c, { documentId: d.documentId, roleKeys: ["production"], userIds: [] }));
    await approve(s, d.revisionId);
    const mine = await as(s, s.op1, (c) => listMyAcknowledgements(c, s.op1));
    expect(mine).toEqual([{ revisionId: d.revisionId, docNumber: d.docNumber, title: "Cleanroom Gowning", revisionNo: 0, requestedAt: expect.any(Date) }]);
    await as(s, s.op1, (c) => acknowledgeRevision(c, d.revisionId));
    expect(await as(s, s.op1, (c) => listMyAcknowledgements(c, s.op1))).toEqual([]);
    await expect(as(s, s.op1, (c) => acknowledgeRevision(c, d.revisionId))).rejects.toThrow(/nothing to confirm/);
    await expect(as(s, s.visitor, (c) => acknowledgeRevision(c, d.revisionId))).rejects.toThrow(/nothing to confirm/);
    await expect(admin.query(`UPDATE doc.acknowledgement SET acknowledged_at = now() - interval '1 day' WHERE user_id = $1`, [s.op1])).rejects.toThrow(/cannot be changed/);
    const record = await as(s, s.author, (c) => acknowledgementRecord(c, d.revisionId));
    expect(record.map((r) => [r.userName, r.status])).toEqual([
      ["op1", "acknowledged"],
      ["op2", "pending"],
    ]);
    expect(record[0]?.acknowledgedAt).toBeInstanceOf(Date);
    // The next revision supersedes this one: open requests are cancelled, confirmations kept.
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Update" }));
    await approve(s, next.revisionId);
    expect((await as(s, s.author, (c) => acknowledgementRecord(c, d.revisionId))).map((r) => r.status)).toEqual(["acknowledged", "cancelled"]);
    expect((await as(s, s.op2, (c) => listMyAcknowledgements(c, s.op2))).map((a) => a.revisionId)).toEqual([next.revisionId]);
    // Withdrawing the effective revision cancels its open requests too.
    await act(s, s.approver, { revisionId: next.revisionId, action: "withdraw", signature, reason: "Withdrawn" });
    expect(await as(s, s.op2, (c) => listMyAcknowledgements(c, s.op2))).toEqual([]);
  });

  it("follows the tenant setting: training replaces the confirmation, 'off' only informs, unset only informs", async () => {
    for (const [mode, expectAcks, title] of [
      ["when_no_training", 0, "New effective revision: %, for your information"],
      ["off", 0, "New effective revision: %, for your information"],
      [null, 0, "New effective revision: %, for your information"],
    ] as const) {
      const s = await setup(mode);
      const d = await draft(s); // SOP revisions require training in the test tenant
      await as(s, s.author, (c) => setDistribution(c, { documentId: d.documentId, roleKeys: ["production"], userIds: [] }));
      await approve(s, d.revisionId);
      const acks = await admin.query(`SELECT count(*)::int AS n FROM doc.acknowledgement WHERE tenant_id = $1`, [s.tenantId]);
      expect(acks.rows[0].n).toBe(expectAcks);
      expect((await notes(s, "doc.distributed"))[0]?.title).toBe(title.replace("%", `${d.docNumber} Rev 00`));
    }
    // when_no_training asks for confirmation when the revision needs no training.
    const s = await setup("when_no_training");
    const d = await draft(s);
    await admin.query(`UPDATE doc.revision SET training_required = false WHERE id = $1`, [d.revisionId]);
    await as(s, s.author, (c) => setDistribution(c, { documentId: d.documentId, roleKeys: ["production"], userIds: [] }));
    await approve(s, d.revisionId);
    expect((await as(s, s.op1, (c) => listMyAcknowledgements(c, s.op1))).map((a) => a.revisionId)).toEqual([d.revisionId]);
    await expect(as(s, s.author, (c) => configureReadAcknowledgement(c, { mode: "all" }))).rejects.toThrow(/doc.admin/);
  });
});
