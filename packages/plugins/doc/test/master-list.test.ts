import { withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { actOnRevision } from "../src/actions";
import { createDocument, startRevision } from "../src/documents";
import { listDocuments } from "../src/master-list";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier } from "./helpers";

const admin = adminPool();
const app = appPool();

describe('@req("DOC-REQ-090") master document list (register; PDF/Excel export not yet built)', () => {
  it("lists every document with its effective revision, due date and open revision, ordered by number", async () => {
    const s = await setupTenant(app, admin);
    const as = <T,>(userId: string, fn: (c: import("pg").PoolClient) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId }, fn);
    const sop = await as(s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department: "SCM" }));
    const qm = await as(s.author, (c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    let lock = 1;
    for (const [sectionKey, v] of Object.entries(completeSections)) {
      lock = await as(s.author, (c) => saveSection(c, { revisionId: sop.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
    }
    const today = await dbDate(admin);
    const run = (userId: string, input: Parameters<typeof actOnRevision>[2]) =>
      as(userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));
    await run(s.author, { revisionId: sop.revisionId, action: "submit", signature });
    await run(s.checker, { revisionId: sop.revisionId, action: "check", signature });
    await run(s.approver, { revisionId: sop.revisionId, action: "approve", signature, effectiveDate: today });
    const next = await as(s.author, (c) => startRevision(c, { documentId: sop.documentId, changeType: "substantive", reason: "Update" }));

    const list = await withTenant(app, { tenantId: s.tenantId }, (c) => listDocuments(c));
    expect(list).toEqual([
      {
        documentId: qm.documentId,
        docNumber: "RGI-QM-001",
        title: "Quality Manual",
        typeCode: "QM",
        department: null,
        status: "active",
        effective: null,
        open: { revisionId: qm.revisionId, revisionNo: 0, status: "draft" },
      },
      {
        documentId: sop.documentId,
        docNumber: "RGI-SOP-SCM-001",
        title: "Vendor Evaluation",
        typeCode: "SOP",
        department: "SCM",
        status: "active",
        effective: { revisionId: sop.revisionId, revisionNo: 0, effectiveDate: today, revisionDueDate: expect.any(String) },
        open: { revisionId: next.revisionId, revisionNo: 1, status: "draft" },
      },
    ]);
  });
});
