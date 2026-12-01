import { withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, getRevision, listForms, startRevision } from "../src/documents";
import { defineDocumentType } from "../src/types";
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
