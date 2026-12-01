import { createFormRecord, withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, getRevision, listForms, startRevision } from "../src/documents";
import { defineDocumentType } from "../src/types";
import { docTemplateProvider, setFormSchema } from "../src/form-templates";
import { adminPool, appPool, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

async function setup() {
  const s = await setupTenant(app, admin);
  await as(s, s.docAdmin, (c) =>
    defineDocumentType(c, { code: "FORM", name: "Form template", numberingScheme: "form", formNumbering: true, usesDepartment: false, authoringMode: "file", reviewIntervalMonths: 24 }),
  );
  return s;
}

describe('@req("DOC-REQ-003") form numbers derive from the parent document', () => {
  it("numbers forms <parent>-Fnn in order, inherits the department, and adds the revision suffix itself", async () => {
    const s = await setup();
    const sop = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department: "SCM" }));
    const f1 = await as(s, s.author, (c) => createDocument(c, { typeCode: "FORM", title: "Vendor Evaluation Report", parentDocumentId: sop.documentId }));
    const f2 = await as(s, s.author, (c) => createDocument(c, { typeCode: "FORM", title: "Vendor Rating Sheet", parentDocumentId: sop.documentId }));
    expect([f1.docNumber, f2.docNumber]).toEqual([`${sop.docNumber}-F01`, `${sop.docNumber}-F02`]);
    const rev = await as(s, undefined, (c) => getRevision(c, f1.revisionId));
    expect(rev).toMatchObject({ department: "SCM", displayNumber: `${sop.docNumber}-F01-00` });
    expect((await as(s, undefined, (c) => getRevision(c, sop.revisionId))).displayNumber).toBe(sop.docNumber);
    expect((await as(s, undefined, (c) => listForms(c, sop.documentId))).map((f) => [f.docNumber, f.title])).toEqual([
      [`${sop.docNumber}-F01`, "Vendor Evaluation Report"],
      [`${sop.docNumber}-F02`, "Vendor Rating Sheet"],
    ]);
    // A new form revision gets the next suffix automatically.
    await admin.query(`UPDATE doc.revision SET source_file_id = gen_random_uuid(), source_sha256 = $2 WHERE id = $1`, [f1.revisionId, "d".repeat(64)]);
    await act(s, s.author, { revisionId: f1.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: f1.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: f1.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: f1.documentId, changeType: "substantive", reason: "New field" }));
    expect((await as(s, undefined, (c) => getRevision(c, next.revisionId))).displayNumber).toBe(`${sop.docNumber}-F01-01`);
  });

  it("refuses forms without a valid parent and parents on other types", async () => {
    const s = await setup();
    const sop = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "S", department: "QA" }));
    const form = await as(s, s.author, (c) => createDocument(c, { typeCode: "FORM", title: "F", parentDocumentId: sop.documentId }));
    const create = (input: Parameters<typeof createDocument>[1]) => as(s, s.author, (c) => createDocument(c, input));
    // A form of a document without department (e.g. the Quality Manual) has none either.
    const qm = await create({ typeCode: "QM", title: "Quality Manual" });
    const qmForm = await create({ typeCode: "FORM", title: "Management review minutes", parentDocumentId: qm.documentId });
    expect((await as(s, undefined, (c) => getRevision(c, qmForm.revisionId))).department).toBeNull();
    await expect(create({ typeCode: "FORM", title: "No parent" })).rejects.toThrow(/belongs to a parent document/);
    await expect(create({ typeCode: "FORM", title: "Bad parent", parentDocumentId: "00000000-0000-0000-0000-000000000000" })).rejects.toThrow(/unknown parent/);
    await expect(create({ typeCode: "FORM", title: "Form of a form", parentDocumentId: form.documentId })).rejects.toThrow(/cannot own forms/);
    await expect(create({ typeCode: "SOP", title: "SOP with parent", department: "QA", parentDocumentId: sop.documentId })).rejects.toThrow(/only forms/);
  });
});

describe('@req("DOC-REQ-071") controlled form templates', () => {
  const schemaV0 = { fields: [{ key: "vendor", label: "Vendor", type: "text" as const, required: true }] };
  const schemaV1 = { fields: [...schemaV0.fields, { key: "rating", label: "Rating", type: "number" as const, min: 1, max: 5 }] };
  const approve = async (s: DocSetup, revisionId: string) => {
    await admin.query(`UPDATE doc.revision SET source_file_id = gen_random_uuid(), source_sha256 = $2 WHERE id = $1`, [revisionId, "e".repeat(64)]);
    await act(s, s.author, { revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
  };

  it("versions the schema with the form revision and serves only the effective one to new records", async () => {
    const s = await setup();
    const sop = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department: "SCM" }));
    const form = await as(s, s.author, (c) => createDocument(c, { typeCode: "FORM", title: "Vendor Evaluation Report", parentDocumentId: sop.documentId }));
    const provider = (c: pg.PoolClient) => docTemplateProvider.getEffectiveTemplate(c, form.docNumber);
    await as(s, s.author, (c) => setFormSchema(c, { revisionId: form.revisionId, schema: schemaV0 }));
    expect(await as(s, s.author, provider)).toBeNull(); // a draft cannot be used
    await approve(s, form.revisionId);
    expect(await as(s, s.author, provider)).toEqual({ formNumber: form.docNumber, version: 0, schema: schemaV0, controlled: true });
    const sig = await admin.query(`SELECT content_hash FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2`, [s.tenantId, form.revisionId]);
    expect(sig.rowCount).toBe(3);
    await expect(as(s, s.author, (c) => setFormSchema(c, { revisionId: form.revisionId, schema: schemaV1 }))).rejects.toThrow(/only a draft/);
    // Records are created on the effective version through the kernel port.
    const record = await as(s, s.author, (c) => createFormRecord(c, docTemplateProvider, { formNumber: form.docNumber, recordType: "test", recordId: "r1", data: { vendor: "Acme" } }));
    expect(record).toMatchObject({ ok: true });
    // A new revision starts from the previous schema; its changes apply only once it becomes effective.
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: form.documentId, changeType: "substantive", reason: "Add rating" }));
    expect((await as(s, s.author, (c) => getRevision(c, next.revisionId))).formSchema).toEqual(schemaV0);
    await as(s, s.author, (c) => setFormSchema(c, { revisionId: next.revisionId, schema: schemaV1 }));
    expect((await as(s, s.author, provider))?.version).toBe(0);
    await approve(s, next.revisionId);
    expect(await as(s, s.author, provider)).toMatchObject({ version: 1, schema: schemaV1 });
    const audit = await admin.query(`SELECT count(*)::int AS n FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'doc.revision.form_schema_set'`, [s.tenantId]);
    expect(audit.rows[0].n).toBe(2);
  });

  it("refuses invalid schemas, non-form documents, other authors' permissions and unknown forms", async () => {
    const s = await setup();
    const sop = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "S", department: "QA" }));
    const form = await as(s, s.author, (c) => createDocument(c, { typeCode: "FORM", title: "F", parentDocumentId: sop.documentId }));
    await expect(as(s, s.author, (c) => setFormSchema(c, { revisionId: sop.revisionId, schema: schemaV0 }))).rejects.toThrow(/only forms/);
    await expect(as(s, s.author, (c) => setFormSchema(c, { revisionId: form.revisionId, schema: { fields: [] } }))).rejects.toThrow();
    await expect(as(s, s.checker, (c) => setFormSchema(c, { revisionId: form.revisionId, schema: schemaV0 }))).rejects.toThrow(/permission denied/);
    expect(await as(s, s.author, (c) => docTemplateProvider.getEffectiveTemplate(c, "NOPE-F01"))).toBeNull();
  });
});
