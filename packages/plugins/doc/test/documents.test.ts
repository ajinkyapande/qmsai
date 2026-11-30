import { withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { createDocument, getRevision } from "../src/documents";
import { adminPool, appPool, setupTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

describe('@req("DOC-REQ-002") @req("DOC-REQ-005") numbering with department tokens', () => {
  it("numbers documents from the type's scheme, per department, and never reuses numbers", async () => {
    const s = await setupTenant(app, admin);
    const as = <T,>(fn: (c: pg.PoolClient) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId: s.author }, fn);
    const a = await as((c) => createDocument(c, { typeCode: "SOP", title: "Vendor Identification", department: "SCM" }));
    const b = await as((c) => createDocument(c, { typeCode: "SOP", title: "Vendor Quality Agreements", department: "SCM" }));
    const q = await as((c) => createDocument(c, { typeCode: "SOP", title: "SOP of SOP", department: "QA" }));
    const m = await as((c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    expect([a.docNumber, b.docNumber, q.docNumber, m.docNumber]).toEqual(["RGI-SOP-SCM-001", "RGI-SOP-SCM-002", "RGI-SOP-QA-001", "RGI-QM-001"]);
  });

  it("creates revision 00 as a draft with its own approval workflow, owned by the creator", async () => {
    const s = await setupTenant(app, admin);
    const created = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
      createDocument(c, { typeCode: "SOP", title: "Vendor Identification", department: "SCM" }),
    );
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, created.revisionId));
    expect(rev).toMatchObject({ revisionNo: 0, status: "draft", changeType: "new", trainingRequired: true, templateKey: "rgi_sop", templateVersion: 1 });
    const inst = await admin.query(`SELECT workflow_key, state, record_id FROM kernel.workflow_instance WHERE id = $1`, [rev.workflowInstanceId]);
    expect(inst.rows[0]).toEqual({ workflow_key: "doc.revision", state: "draft", record_id: created.revisionId });
    const doc = await admin.query(`SELECT owner_user_id, title FROM doc.document WHERE id = $1`, [created.documentId]);
    expect(doc.rows[0]).toEqual({ owner_user_id: s.author, title: "Vendor Identification" });
    const audit = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'doc.document.created'`, [s.tenantId]);
    expect(audit.rows).toHaveLength(1);
  });

  it("refuses unknown types, missing departments and users without permission", async () => {
    const s = await setupTenant(app, admin);
    const as = <T,>(userId: string, fn: (c: pg.PoolClient) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId }, fn);
    await expect(as(s.author, (c) => createDocument(c, { typeCode: "XX", title: "x" }))).rejects.toThrow(/unknown document type "XX"/);
    await expect(as(s.author, (c) => createDocument(c, { typeCode: "SOP", title: "x" }))).rejects.toThrow(/department/);
    await expect(as(s.outsider, (c) => createDocument(c, { typeCode: "QM", title: "x" }))).rejects.toThrow(/permission denied: doc.document.create/);
    await expect(withTenant(app, { tenantId: s.tenantId }, (c) => createDocument(c, { typeCode: "QM", title: "x" }))).rejects.toThrow(/permission denied/);
  });

  it("fails for an unknown revision", async () => {
    const s = await setupTenant(app, admin);
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, "77777777-7777-4777-8777-777777777777")),
    ).rejects.toThrow(/unknown revision/);
  });
});

describe('@req("DOC-REQ-004") no duplicate numbers or revisions', () => {
  it("rejects a second document with the same number and a second revision with the same number", async () => {
    const s = await setupTenant(app, admin);
    const created = await withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
      createDocument(c, { typeCode: "SOP", title: "Vendor Quality Agreements", department: "SCM" }),
    );
    // Simulates the real defect found in D1B: two different files both labelled SCM-002 Rev 02.
    await expect(
      admin.query(`INSERT INTO doc.document (tenant_id, doc_number, type_code, title) VALUES ($1, 'RGI-SOP-SCM-001', 'SOP', 'Copy')`, [s.tenantId]),
    ).rejects.toThrow(/duplicate key/);
    await expect(
      admin.query(
        `INSERT INTO doc.revision (tenant_id, document_id, revision_no, status, change_type, training_required)
         VALUES ($1, $2, 0, 'withdrawn', 'new', true)`,
        [s.tenantId, created.documentId],
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});
