import { contentHash, setGateAbsentMode, withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { activateDueRevisions, actOnRevision, computeRevisionDueDate, type RevisionActionInput } from "../src/actions";
import { createDocument, getRevision, revisionHistory, revisionSignedContent, startRevision } from "../src/documents";
import { saveSection, setRevisionLinks } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

async function newSop(s: DocSetup) {
  return withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
    createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation, Monitoring and Improvement", department: "SCM" }),
  );
}

async function fill(s: DocSetup, revisionId: string, sections = completeSections) {
  let lock = (await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, revisionId))).lockVersion;
  for (const [sectionKey, v] of Object.entries(sections)) {
    lock = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
      saveSection(c, { revisionId, sectionKey, ...v, expectedLockVersion: lock }),
    );
  }
}

const act = (s: DocSetup, userId: string | undefined, input: RevisionActionInput) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, (c) =>
    actOnRevision(c, { gates: s.gates, verifier }, input),
  );

async function approve(s: DocSetup, revisionId: string, effectiveDate: string) {
  expect(await act(s, s.author, { revisionId, action: "submit", signature })).toMatchObject({ ok: true });
  expect(await act(s, s.checker, { revisionId, action: "check", signature })).toMatchObject({ ok: true });
  return act(s, s.approver, { revisionId, action: "approve", signature, effectiveDate });
}

const status = async (s: DocSetup, revisionId: string) =>
  (await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, revisionId))).status;

describe('@req("DOC-REQ-020") revision lifecycle runs on the workflow definition', () => {
  it("moves draft -> in review -> pending approval -> effective, and back to draft on return", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    expect(await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature })).toEqual({ ok: true, status: "in_review" });
    expect(await act(s, s.checker, { revisionId: d.revisionId, action: "return", reason: "Clarify 7.1.2" })).toEqual({ ok: true, status: "draft" });
    expect(await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature })).toMatchObject({ status: "in_review" });
    expect(await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature })).toMatchObject({ status: "pending_approval" });
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) })).toEqual({
      ok: true,
      status: "effective",
    });
  });

  it("passes refusals from the workflow through unchanged", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    expect(await act(s, s.outsider, { revisionId: d.revisionId, action: "submit", signature })).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await status(s, d.revisionId)).toBe("draft");
  });

  it("refuses to submit while required sections are missing, listing them", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId, { purpose: completeSections.purpose! });
    const result = await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    expect(result).toMatchObject({ ok: false, code: "incomplete" });
    if (result.ok) throw new Error("expected refusal");
    expect(result.missing).toEqual(["scope", "definition", "health_safety", "responsibility", "material", "procedure", "calibrations", "process_map", "reference", "cross_reference", "annexures"]);
  });

  it("lets a file-based document be submitted without sections once its file is attached (DOC-REQ-013)", async () => {
    const s = await setupTenant(app, admin);
    const qm = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    // The file is attached directly here; attaching through the store is covered in files.test.ts.
    await admin.query(`UPDATE doc.revision SET source_file_id = gen_random_uuid(), source_sha256 = $2 WHERE id = $1`, [qm.revisionId, "c".repeat(64)]);
    expect(await act(s, s.author, { revisionId: qm.revisionId, action: "submit", signature })).toMatchObject({ ok: true, status: "in_review" });
  });
});

describe('@req("DOC-REQ-021") signatures with meanings, bound to the revision content', () => {
  it("records Prepared / Checked / Approved for issue against the revision's content hash", async () => {
    const s = await setupTenant(app, admin);
    const form = await newSop(s);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
      setRevisionLinks(c, { revisionId: d.revisionId, links: [{ type: "annexure", targetDocumentId: form.documentId }] }),
    );
    await approve(s, d.revisionId, await dbDate(admin));
    const content = await withTenant(app, { tenantId: s.tenantId }, (c) => revisionSignedContent(c, d.revisionId));
    expect(content).toMatchObject({
      docNumber: d.docNumber,
      revisionNo: 0,
      title: "Vendor Evaluation, Monitoring and Improvement",
      links: [{ type: "annexure", targetDocNumber: form.docNumber }],
    });
    const { rows } = await admin.query(
      `SELECT meaning, content_hash, user_id FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2 ORDER BY signed_at`,
      [s.tenantId, d.revisionId],
    );
    expect(rows).toEqual([
      { meaning: "Prepared", content_hash: contentHash(content), user_id: s.author },
      { meaning: "Checked — reviewed for adequacy", content_hash: contentHash(content), user_id: s.checker },
      { meaning: "Approved for issue", content_hash: contentHash(content), user_id: s.approver },
    ]);
  });
});

describe('@req("DOC-REQ-022") preparer, checker and approver are different people', () => {
  it("refuses the preparer as checker", async () => {
    const s = await setupTenant(app, admin);
    await withTenant(app, { tenantId: s.tenantId }, async (c) => {
      await c.query(`INSERT INTO kernel.role_permission (tenant_id, role_key, permission) VALUES (kernel.current_tenant_id(), 'author', 'doc.revision.check')`);
    });
    const d = await newSop(s);
    await fill(s, d.revisionId);
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    expect(await act(s, s.author, { revisionId: d.revisionId, action: "check", signature })).toMatchObject({ ok: false, code: "sod_violation" });
  });
});

describe('@req("DOC-REQ-024") new revisions need a reason; history is generated', () => {
  it("starts a substantive revision from the effective one and generates the revision history", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    await approve(s, d.revisionId, await dbDate(admin));
    const as = <T,>(fn: (c: pg.PoolClient) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId: s.author }, fn);
    await expect(as((c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: " " }))).rejects.toThrow(/reason/);
    const next = await as((c) =>
      startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Evaluation criteria and weights added", changedSections: ["procedure"] }),
    );
    expect(next.revisionNo).toBe(1);
    // The new draft starts from the effective revision's sections.
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, next.revisionId));
    expect(rev.sections.procedure).toEqual({ content: completeSections.procedure!.content, notApplicable: false });
    expect(rev).toMatchObject({ changeType: "substantive", changedSections: ["procedure"], reason: "Evaluation criteria and weights added" });
    await expect(as((c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "again" }))).rejects.toThrow(/already has an open revision/);
    await approve(s, next.revisionId, await dbDate(admin));
    expect(await withTenant(app, { tenantId: s.tenantId }, (c) => revisionHistory(c, d.documentId))).toEqual([
      { revisionNo: 0, effectiveDate: await dbDate(admin), reason: "New issuance", status: "superseded" },
      { revisionNo: 1, effectiveDate: await dbDate(admin), reason: "Evaluation criteria and weights added", status: "effective" },
    ]);
  });

  it("cannot revise a document that has no effective revision, or one that does not exist", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await admin.query(`UPDATE doc.revision SET status = 'withdrawn' WHERE id = $1`, [d.revisionId]);
    const as = <T,>(fn: (c: pg.PoolClient) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId: s.author }, fn);
    await expect(as((c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "x" }))).rejects.toThrow(/no effective revision/);
    await expect(as((c) => startRevision(c, { documentId: "99999999-9999-4999-8999-999999999999", changeType: "substantive", reason: "x" }))).rejects.toThrow(/unknown document/);
  });
});

describe('@req("DOC-REQ-026") effective dates', () => {
  it("requires an effective date of today or later to approve, and activates future dates when due", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature })).toMatchObject({ ok: false, code: "effective_date_required" });
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin, -1) })).toMatchObject({
      ok: false,
      code: "effective_date_in_past",
    });
    const tomorrow = await dbDate(admin, 1);
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: tomorrow })).toEqual({ ok: true, status: "approved" });
    expect(await activateDueRevisions(app, s.tenantId, { gates: s.gates })).toEqual({ activated: 0, blocked: 0 });
    expect(await activateDueRevisions(app, s.tenantId, { gates: s.gates }, { today: tomorrow })).toEqual({ activated: 1, blocked: 0 });
    expect(await status(s, d.revisionId)).toBe("effective");
  });
});

describe('@req("DOC-REQ-027") training gate before a revision becomes effective', () => {
  it("blocks while the gate fails (enforce) and activates once it passes", async () => {
    const s = await setupTenant(app, admin);
    let trained = false;
    s.gates.register("doc.revision.make_effective", {
      id: "peo.trained",
      plugin: "peo",
      check: async () => (trained ? { outcome: "pass" } : { outcome: "fail", reason: "3 users not trained" }),
    });
    await withTenant(app, { tenantId: s.tenantId }, (c) =>
      setGateAbsentMode(c, { gate: "doc.revision.make_effective", provider: "peo.trained", mode: "enforce" }),
    );
    const d = await newSop(s);
    await fill(s, d.revisionId);
    expect(await approve(s, d.revisionId, await dbDate(admin))).toEqual({ ok: true, status: "approved" });
    expect(await activateDueRevisions(app, s.tenantId, { gates: s.gates })).toEqual({ activated: 0, blocked: 1 });
    await admin.query(`INSERT INTO kernel.plugin_enablement (tenant_id, plugin, enabled) VALUES ($1, 'peo', true)`, [s.tenantId]);
    expect(await activateDueRevisions(app, s.tenantId, { gates: s.gates })).toEqual({ activated: 0, blocked: 1 });
    trained = true;
    expect(await activateDueRevisions(app, s.tenantId, { gates: s.gates })).toEqual({ activated: 1, blocked: 0 });
    const evals = await admin.query(`SELECT outcome FROM kernel.gate_evaluation WHERE tenant_id = $1 ORDER BY evaluated_at`, [s.tenantId]);
    expect(evals.rows.map((r) => r.outcome)).toEqual(["fail", "fail", "fail", "pass"]);
  });
});

describe('@req("DOC-REQ-028") @req("DOC-REQ-094") one effective revision; the previous one is superseded; events', () => {
  it("supersedes the previous revision in the same step and publishes both events", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    await approve(s, d.revisionId, await dbDate(admin));
    const next = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
      startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Updated" }),
    );
    await approve(s, next.revisionId, await dbDate(admin));
    expect([await status(s, d.revisionId), await status(s, next.revisionId)]).toEqual(["superseded", "effective"]);
    await expect(admin.query(`UPDATE doc.revision SET status = 'effective' WHERE id = $1`, [d.revisionId])).rejects.toThrow(/duplicate key/);
    const events = await admin.query(
      `SELECT type, payload FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'doc.%' AND type <> 'doc.revision.approved' ORDER BY position`,
      [s.tenantId],
    );
    expect(events.rows.map((e) => e.type)).toEqual(["doc.revision.effective", "doc.revision.superseded", "doc.revision.effective"]);
    expect(events.rows[2].payload).toMatchObject({
      documentId: d.documentId,
      docNumber: d.docNumber,
      revisionId: next.revisionId,
      revisionNo: 1,
      documentTypeCode: "SOP",
      department: "SCM",
      changeType: "substantive",
      trainingRequired: true,
      previousRevisionId: d.revisionId,
    });
    expect(events.rows[1].payload).toEqual({ documentId: d.documentId, revisionId: d.revisionId, supersededByRevisionId: next.revisionId });
    // A superseded revision is closed: no further actions.
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "withdraw", signature, reason: "x" })).toEqual({
      ok: false,
      code: "closed",
      message: "revision is superseded",
    });
  });
});

describe('@req("DOC-REQ-029") withdrawing', () => {
  it("makes an effective revision obsolete with a reason, withdraws the document and publishes the event", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    await approve(s, d.revisionId, await dbDate(admin));
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "withdraw", signature })).toMatchObject({ ok: false, code: "reason_required" });
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "withdraw", signature, reason: "Merged into SCM-003" })).toEqual({
      ok: true,
      status: "obsolete",
    });
    const doc = await admin.query(`SELECT status FROM doc.document WHERE id = $1`, [d.documentId]);
    expect(doc.rows[0]).toEqual({ status: "withdrawn" });
    const ev = await admin.query(`SELECT payload FROM kernel.outbox WHERE tenant_id = $1 AND type = 'doc.revision.obsoleted'`, [s.tenantId]);
    expect(ev.rows).toEqual([{ payload: { documentId: d.documentId, revisionId: d.revisionId, reason: "Merged into SCM-003" } }]);
  });

  it("withdraws a draft that never became effective without obsoleting anything", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    expect(await act(s, s.approver, { revisionId: d.revisionId, action: "withdraw", signature, reason: "Not needed" })).toEqual({ ok: true, status: "withdrawn" });
    const doc = await admin.query(`SELECT status FROM doc.document WHERE id = $1`, [d.documentId]);
    expect(doc.rows[0]).toEqual({ status: "active" });
  });
});

describe('@req("DOC-REQ-030") retraining flag per change type', () => {
  it("requires training for new and substantive revisions, and follows the tenant setting for periodic no-change", async () => {
    for (const setting of [true, false]) {
      const s = await setupTenant(app, admin, { periodicNoChangeRequiresTraining: setting });
      const d = await newSop(s);
      await fill(s, d.revisionId);
      await approve(s, d.revisionId, await dbDate(admin));
      const next = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
        startRevision(c, { documentId: d.documentId, changeType: "periodic_no_change", reason: "No change, periodic revision" }),
      );
      const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, next.revisionId));
      expect(rev.trainingRequired).toBe(setting);
    }
  });
});

describe('@req("DOC-REQ-040") revision-due date', () => {
  it("follows the type's rule; RGI examples: effective + 24 months - 1 day", () => {
    expect(computeRevisionDueDate("2026-01-02", 24, 1)).toBe("2028-01-01"); // SCM-004/005/006/007
    expect(computeRevisionDueDate("2026-01-11", 24, 1)).toBe("2028-01-10"); // SCM-003
    expect(computeRevisionDueDate("2026-01-01", 24, 1)).toBe("2027-12-31"); // SCM-002, SCM-008
    expect(computeRevisionDueDate("2026-01-31", 1, 0)).toBe("2026-02-28"); // month end is clamped
  });

  it("is stored at approval", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    const today = await dbDate(admin);
    await approve(s, d.revisionId, today);
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, d.revisionId));
    expect(rev).toMatchObject({ effectiveDate: today, revisionDueDate: computeRevisionDueDate(today, 24, 1) });
  });
});

describe('@req("DOC-REQ-099") approval is published before effectivity', () => {
  it("publishes doc.revision.approved (with training flag and effective date) before doc.revision.effective", async () => {
    const s = await setupTenant(app, admin);
    const d = await newSop(s);
    await fill(s, d.revisionId);
    const today = await dbDate(admin);
    await approve(s, d.revisionId, today);
    const events = await admin.query(`SELECT type, payload FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'doc.revision.%' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((e) => e.type)).toEqual(["doc.revision.approved", "doc.revision.effective"]);
    const { previousRevisionId, ...facts } = events.rows[1].payload;
    expect(previousRevisionId).toBeNull();
    expect(events.rows[0].payload).toEqual(facts);
    expect(events.rows[0].payload).toMatchObject({ revisionId: d.revisionId, docNumber: d.docNumber, trainingRequired: true, effectiveDate: today });
  });
});
