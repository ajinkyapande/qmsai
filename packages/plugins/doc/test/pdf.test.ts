import { withTenant, type FileStore } from "@qms/kernel";
import type pg from "pg";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, startRevision } from "../src/documents";
import { configureLayout, renderRevisionPdf, revisionPdfForDownload, storeApprovedPdf } from "../src/pdf";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

function memoryStore() {
  const objects = new Map<string, Uint8Array>();
  const store: FileStore = {
    signedUploadUrl: async () => Promise.reject(new Error("unused")),
    signedDownloadUrl: async () => Promise.reject(new Error("unused")),
    head: async (p) => (objects.has(p) ? { size: (objects.get(p) as Uint8Array).length } : null),
    put: async (p, bytes) => void objects.set(p, bytes),
    get: async (p) => objects.get(p) as Uint8Array,
  };
  return { store, objects };
}

/** All text of a PDF, page by page (pdf.js). */
async function pdfText(bytes: Uint8Array): Promise<string[]> {
  const doc = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " "));
  }
  return pages;
}

const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

async function setup() {
  const s = await setupTenant(app, admin);
  await as(s, s.docAdmin, (c) =>
    configureLayout(c, {
      companyName: "Reach Global India Pvt. Ltd.",
      confidentialityNote: "Confidential: property of the company. Do not copy without approval.",
      formNumbers: { SOP: "RGI-SOP-QA-001-F01-00" },
    }),
  );
  return s;
}

async function draft(s: DocSetup) {
  const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Vendor Evaluation", department: "SCM" }));
  let lock = 1;
  for (const [sectionKey, v] of Object.entries(completeSections)) {
    lock = await as(s, s.author, (c) => saveSection(c, { revisionId: d.revisionId, sectionKey, ...v, expectedLockVersion: lock }));
  }
  return d;
}

async function approved(s: DocSetup) {
  const d = await draft(s);
  await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
  await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
  await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
  return d;
}

describe('@req("DOC-REQ-060") structured revisions render in the tenant layout', () => {
  it("prints the header block, numbered sections, revision history, sign-off and footer", async () => {
    const s = await setup();
    const d = await approved(s);
    const text = (await pdfText(await as(s, undefined, (c) => renderRevisionPdf(c, d.revisionId)))).join(" ");
    for (const expected of [
      "Reach Global India Pvt. Ltd.",
      d.docNumber,
      "Vendor Evaluation",
      "Revision 00",
      `Effective date ${await dbDate(admin)}`,
      "Revision due",
      "Page 1 of",
      "1 Purpose",
      "To lay down the procedure for vendor evaluation.",
      "3 Definition",
      "Not applicable",
      "7.1.1 Identify performance parameters for the vendor.",
      "RGI-SOP-SCM-007-F01-00 Vendor Evaluation Report",
      "14 Revision history",
      "New issuance",
      "Prepared by",
      "author@x.example",
      "Checked — reviewed for adequacy",
      "Approved for issue",
      "RGI-SOP-QA-001-F01-00",
      "Confidential: property of the company.",
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain("DRAFT");
  });

  it("marks drafts and works without layout settings", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    const text = (await pdfText(await as(s, undefined, (c) => renderRevisionPdf(c, d.revisionId)))).join(" ");
    expect(text).toContain("DRAFT — NOT APPROVED");
    expect(text).toContain("Not yet effective");
    expect(text).not.toContain("Prepared by author");
  });

  it("lists a revision approved for a future date in its own history, and clears empty layout values", async () => {
    const s = await setup();
    const d = await draft(s);
    await act(s, s.author, { revisionId: d.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: d.revisionId, action: "check", signature });
    const later = await dbDate(admin, 10);
    await act(s, s.approver, { revisionId: d.revisionId, action: "approve", signature, effectiveDate: later });
    const first = (await pdfText(await as(s, undefined, (c) => renderRevisionPdf(c, d.revisionId)))).join(" ");
    expect(first).toContain(`Revision 00 ${later} New issuance`);
    // A substantive revision approved for later shows its own reason.
    const e = await approved(s);
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: e.documentId, changeType: "substantive", reason: "Added ABC classes" }));
    await act(s, s.author, { revisionId: next.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: next.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: next.revisionId, action: "approve", signature, effectiveDate: later });
    expect((await pdfText(await as(s, undefined, (c) => renderRevisionPdf(c, next.revisionId)))).join(" ")).toContain(`Revision 01 ${later} Added ABC classes`);
    await as(s, s.docAdmin, (c) => configureLayout(c, { companyName: "", confidentialityNote: "", formNumbers: { SOP: "" } }));
    const plain = (await pdfText(await as(s, undefined, (c) => renderRevisionPdf(c, e.revisionId)))).join(" ");
    expect(plain).not.toContain("Reach Global");
    expect(plain).not.toContain("RGI-SOP-QA-001-F01-00");
  });

  it("refuses layout settings without doc.admin and file-based documents", async () => {
    const s = await setup();
    await expect(as(s, s.author, (c) => configureLayout(c, { companyName: "X", confidentialityNote: "", formNumbers: {} }))).rejects.toThrow(/doc.admin/);
    await expect(as(s, s.docAdmin, (c) => configureLayout(c, { companyName: "X", confidentialityNote: "", formNumbers: { NOPE: "F" } }))).rejects.toThrow(/unknown document type NOPE/);
    const qm = await as(s, s.author, (c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    await expect(as(s, undefined, (c) => renderRevisionPdf(c, qm.revisionId))).rejects.toThrow(/file-based/);
  });
});

describe('@req("DOC-REQ-061") the approved PDF is stored once with its hash and is the copy shown', () => {
  it("stores on approval, never re-renders, and refuses a changed file", async () => {
    const s = await setup();
    const m = memoryStore();
    const d = await approved(s);
    const first = await storeApprovedPdf(app, s.tenantId, m.store, d.revisionId);
    expect(first.created).toBe(true);
    expect(await storeApprovedPdf(app, s.tenantId, m.store, d.revisionId)).toEqual({ ...first, created: false });
    expect(m.objects.size).toBe(1);
    const row = await admin.query(`SELECT pdf_file_id, pdf_sha256 FROM doc.revision WHERE id = $1`, [d.revisionId]);
    expect(row.rows[0]).toEqual({ pdf_file_id: first.fileId, pdf_sha256: first.sha256 });
    await expect(admin.query(`UPDATE doc.revision SET pdf_sha256 = $2 WHERE id = $1`, [d.revisionId, "b".repeat(64)])).rejects.toThrow(/cannot be replaced/);
    const download = await as(s, s.checker, (c) => revisionPdfForDownload(c, m.store, d.revisionId, { userName: "Chetan", at: new Date("2026-12-01T10:00:00Z") }));
    expect(download.fileName).toBe(`${d.docNumber} Rev 00.pdf`);
    // Tampering with the stored object is detected, never served.
    const [path] = [...m.objects.keys()];
    m.objects.set(path as string, new TextEncoder().encode("%PDF-1.4 changed"));
    await expect(as(s, s.checker, (c) => revisionPdfForDownload(c, m.store, d.revisionId, { userName: "Chetan", at: new Date() }))).rejects.toThrow(/integrity check failed/);
  });

  it("refuses drafts, and approved revisions whose PDF is not stored yet", async () => {
    const s = await setup();
    const m = memoryStore();
    const d = await draft(s);
    await expect(storeApprovedPdf(app, s.tenantId, m.store, d.revisionId)).rejects.toThrow(/only approved revisions/);
    const a = await approved(s);
    await expect(as(s, s.checker, (c) => revisionPdfForDownload(c, m.store, a.revisionId, { userName: "x", at: new Date() }))).rejects.toThrow(/not stored yet/);
  });
});

describe('@req("DOC-REQ-054") @req("DOC-REQ-062") stamps on every copy given out', () => {
  it("stamps uncontrolled copies with time and user, and watermarks superseded, obsolete and draft copies", async () => {
    const s = await setup();
    const m = memoryStore();
    const d = await approved(s);
    await storeApprovedPdf(app, s.tenantId, m.store, d.revisionId);
    const at = new Date("2026-12-01T10:15:00Z");
    const get = async (revisionId: string) =>
      (await pdfText((await as(s, s.checker, (c) => revisionPdfForDownload(c, m.store, revisionId, { userName: "Chetan Checker", at }))).bytes)).join(" ");
    const effective = await get(d.revisionId);
    expect(effective).toContain("UNCONTROLLED WHEN PRINTED — printed 2026-12-01 10:15 UTC by Chetan Checker");
    expect(effective).not.toContain("SUPERSEDED");

    const next = await as(s, s.author, (c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Update" }));
    expect(await get(next.revisionId)).toContain("DRAFT — NOT APPROVED");
    await act(s, s.author, { revisionId: next.revisionId, action: "submit", signature });
    await act(s, s.checker, { revisionId: next.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: next.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    expect(await get(d.revisionId)).toContain("SUPERSEDED");
    await storeApprovedPdf(app, s.tenantId, m.store, next.revisionId);
    const nextText = await get(next.revisionId);
    expect(nextText).toContain("Update"); // revision history of Rev 01 lists its reason
    await act(s, s.approver, { revisionId: next.revisionId, action: "withdraw", signature, reason: "Withdrawn" });
    expect(await get(next.revisionId)).toContain("OBSOLETE");
    const audit = await admin.query(`SELECT count(*)::int AS n FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'doc.revision.pdf_downloaded'`, [s.tenantId]);
    expect(audit.rows[0].n).toBe(5);
  });
});
