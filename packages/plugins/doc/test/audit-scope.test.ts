import { withTenant, type FileStore } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { reassignOwner } from "../src/access";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { documentAuditTrail } from "../src/audit";
import { acknowledgeRevision, configureReadAcknowledgement, setDistribution } from "../src/distribution";
import { createDocument } from "../src/documents";
import { revisionPdfForDownload, storeApprovedPdf } from "../src/pdf";
import { getQmsScope, setQmsScope } from "../src/scope";
import { saveSection, setRevisionLinks } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));
const secret = { password: "secret" };

function memoryStore(): FileStore {
  const o = new Map<string, Uint8Array>();
  return {
    signedUploadUrl: async () => Promise.reject(new Error("unused")),
    signedDownloadUrl: async () => Promise.reject(new Error("unused")),
    head: async (p) => (o.has(p) ? { size: (o.get(p) as Uint8Array).length } : null),
    put: async (p, b) => void o.set(p, b),
    get: async (p) => o.get(p) as Uint8Array,
  };
}

describe('@req("DOC-REQ-093") every change to a document is in the audit trail, with a view per document', () => {
  it("records creation, edits, links, transitions, signatures, distribution, reading, printing and ownership", async () => {
    const s = await setupTenant(app, admin);
    const store = memoryStore();
    await as(s, s.docAdmin, (c) => configureReadAcknowledgement(c, { mode: "all" }));
    const other = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Other", department: "QA" }));
    const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Audited", department: "QA" }));
    let lock = 1;
    for (const [sectionKey, v] of Object.entries(completeSections)) {
      lock = await as(s, s.author, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
    }
    await as(s, s.author, (c) => setRevisionLinks(c, { revisionId: d.revisionId, links: [{ type: "reference", targetDocumentId: other.documentId }] }));
    await as(s, s.author, (c) => setDistribution(c, { documentId: d.documentId, roleKeys: [], userIds: [s.reviewer] }));
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    await as(s, s.reviewer, (c) => acknowledgeRevision(c, d.revisionId));
    await storeApprovedPdf(app, s.tenantId, store, d.revisionId);
    await as(s, s.checker, (c) => revisionPdfForDownload(c, store, d.revisionId, { userName: "c", at: new Date() }));
    await as(s, s.docAdmin, (c) => reassignOwner(c, { documentId: d.documentId, newOwnerUserId: s.checker, reason: "Handover" }));

    const trail = await as(s, s.docAdmin, (c) => documentAuditTrail(c, d.documentId));
    const actions = new Set(trail.map((e) => e.action));
    for (const expected of [
      "doc.document.created",
      "doc.section.saved",
      "doc.links.set",
      "doc.distribution.set",
      "kernel.workflow.started",
      "kernel.workflow.transitioned",
      "kernel.esign.signed",
      "doc.revision.effective",
      "doc.revision.acknowledged",
      "doc.revision.pdf_stored",
      "kernel.file.generated",
      "doc.revision.pdf_downloaded",
      "kernel.file.read",
      "doc.document.owner_changed",
    ]) {
      expect(actions, expected).toContain(expected);
    }
    // Oldest first, with who and when; nothing from the other document.
    expect(trail.slice(0, 2).map((e) => e.action).sort()).toEqual(["doc.document.created", "kernel.workflow.started"]);
    expect(trail.map((e) => e.seq)).toEqual([...trail.map((e) => e.seq)].sort((a, b) => a - b));
    expect(trail.every((e) => e.at instanceof Date)).toBe(true);
    expect(trail.find((e) => e.action === "doc.document.owner_changed")).toMatchObject({ actorName: "controller@x.example", reason: "Handover" });
    expect(trail.some((e) => e.recordId === other.documentId)).toBe(false);
    await expect(as(s, s.author, (c) => documentAuditTrail(c, d.documentId))).rejects.toThrow(/permission denied/);
    await expect(as(s, s.docAdmin, (c) => documentAuditTrail(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown document/);
  });
});

describe('@req("DOC-REQ-072") QMS scope register', () => {
  it("keeps signed versions of the scope, roles per jurisdiction and clause applicability with justification", async () => {
    const s = await setupTenant(app, admin);
    expect(await as(s, s.outsider, (c) => getQmsScope(c))).toBeNull();
    const qm = await as(s, s.author, (c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    const scope = {
      statement: "Design, manufacture and sale of sterilization packaging and process indicators.",
      roles: [{ jurisdiction: "India", role: "manufacturer" }],
      clauses: [
        { clause: "7.5.3", applicable: false, justification: "No installation: products are single-use consumables." },
        { clause: "7.5.4", applicable: false, justification: "No servicing." },
        { clause: "7.3", applicable: true },
      ],
      qualityManualDocumentId: qm.documentId,
      reason: "Initial scope from the Quality Manual",
      credentials: secret,
    };
    await as(s, s.docAdmin, (c) => setQmsScope(c, verifier, scope));
    await as(s, s.docAdmin, (c) => setQmsScope(c, verifier, { ...scope, roles: [...scope.roles, { jurisdiction: "EU", role: "manufacturer" }], reason: "EU MDR" }));
    const current = await as(s, s.outsider, (c) => getQmsScope(c));
    expect(current).toMatchObject({ version: 2, statement: scope.statement, qualityManualDocNumber: expect.stringMatching(/QM/), reason: "EU MDR", setBy: "controller@x.example" });
    expect(current?.roles).toEqual([{ jurisdiction: "India", role: "manufacturer" }, { jurisdiction: "EU", role: "manufacturer" }]);
    expect(current?.clauses.filter((c) => !c.applicable).map((c) => c.clause)).toEqual(["7.5.3", "7.5.4"]);
    const sig = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_type = 'doc.qms_scope'`, [s.tenantId]);
    expect(sig.rows.map((r) => r.meaning)).toEqual(["QMS scope approved", "QMS scope approved"]);
    await expect(admin.query(`DELETE FROM doc.qms_scope WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();
  });

  it("refuses unjustified exclusions, exclusions outside clauses 6-8, bad clauses, unknown manuals, bad signatures and non-admins", async () => {
    const s = await setupTenant(app, admin);
    const base = { statement: "Scope.", roles: [], clauses: [], reason: "x", credentials: secret };
    const set = (userId: string, input: Partial<Parameters<typeof setQmsScope>[2]>) => as(s, userId, (c) => setQmsScope(c, verifier, { ...base, ...input }));
    await expect(set(s.docAdmin, { clauses: [{ clause: "7.5.3", applicable: false }] })).rejects.toThrow(/justification/);
    await expect(set(s.docAdmin, { clauses: [{ clause: "4.2.4", applicable: false, justification: "x" }] })).rejects.toThrow(/only clauses 6, 7 and 8/);
    await expect(set(s.docAdmin, { clauses: [{ clause: "seven", applicable: true }] })).rejects.toThrow();
    await expect(set(s.docAdmin, { clauses: [{ clause: "7.3", applicable: true }, { clause: "7.3", applicable: false, justification: "x" }] })).rejects.toThrow(/twice/);
    await expect(set(s.docAdmin, { qualityManualDocumentId: "00000000-0000-0000-0000-000000000000" })).rejects.toThrow(/unknown document/);
    await expect(set(s.docAdmin, { statement: " " })).rejects.toThrow();
    await expect(set(s.docAdmin, { credentials: { password: "bad" } })).rejects.toThrow(/e-signature rejected/);
    await expect(set(s.author, {})).rejects.toThrow(/doc.admin/);
    await set(s.docAdmin, {});
    expect((await as(s, s.outsider, (c) => getQmsScope(c)))?.qualityManualDocNumber).toBeNull();
  });
});
