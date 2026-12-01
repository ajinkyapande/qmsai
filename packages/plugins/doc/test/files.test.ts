import { contentHash, withTenant, type FileStore } from "@qms/kernel";
import { PDFDocument } from "pdf-lib";
import type pg from "pg";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { createDocument, getRevision, revisionSignedContent, startRevision } from "../src/documents";
import { attachRevisionFile } from "../src/files";
import { revisionPdfForDownload, storeApprovedPdf } from "../src/pdf";
import { adminPool, appPool, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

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

async function samplePdf(text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(text, { x: 50, y: 700, size: 14 });
  return pdf.save();
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    parts.push(...(await (await doc.getPage(i)).getTextContent()).items.map((it) => ("str" in it ? it.str : "")));
  }
  return parts.join(" ");
}

describe('@req("DOC-REQ-013") file-based documents', () => {
  it("stores the uploaded PDF with its hash, binds signatures to it, and makes it the approved copy", async () => {
    const s = await setupTenant(app, admin);
    const m = memoryStore();
    const qm = await as(s, s.author, (c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    expect(await act(s, s.author, { revisionId: qm.revisionId, action: "submit", signature })).toMatchObject({ ok: false, code: "incomplete", missing: ["file"] });
    const bytes = await samplePdf("Quality Manual RGI-QM-001 Rev 03");
    const attached = await as(s, s.author, (c) => attachRevisionFile(c, m.store, { revisionId: qm.revisionId, fileName: "RGI-QM-001.pdf", contentType: "application/pdf", bytes }));
    const rev = await as(s, undefined, (c) => getRevision(c, qm.revisionId));
    expect(rev).toMatchObject({ sourceFileId: attached.fileId, sourceSha256: attached.sha256, lockVersion: 2 });
    const draftCopy = await as(s, s.author, (c) => revisionPdfForDownload(c, m.store, qm.revisionId, { userName: "Asha", at: new Date() }));
    expect(await pdfText(draftCopy.bytes)).toMatch(/DRAFT — NOT APPROVED[\s\S]*Quality Manual RGI-QM-001 Rev 03|Quality Manual RGI-QM-001 Rev 03[\s\S]*DRAFT — NOT APPROVED/);
    await act(s, s.author, { revisionId: qm.revisionId, action: "submit", signature });
    const signedContent = await as(s, undefined, (c) => revisionSignedContent(c, qm.revisionId));
    expect(signedContent).toMatchObject({ fileSha256: attached.sha256 });
    const sig = await admin.query(`SELECT content_hash FROM kernel.signature WHERE record_id = $1 AND meaning = 'Prepared'`, [qm.revisionId]);
    expect(sig.rows[0].content_hash).toBe(contentHash(signedContent));
    await act(s, s.checker, { revisionId: qm.revisionId, action: "check", signature });
    await act(s, s.approver, { revisionId: qm.revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
    const stored = await storeApprovedPdf(app, s.tenantId, m.store, qm.revisionId);
    expect(stored).toEqual({ fileId: attached.fileId, sha256: attached.sha256, created: true });
    const copy = await as(s, s.checker, (c) => revisionPdfForDownload(c, m.store, qm.revisionId, { userName: "Chetan", at: new Date("2026-12-01T09:00:00Z") }));
    const text = await pdfText(copy.bytes);
    expect(text).toContain("Quality Manual RGI-QM-001 Rev 03");
    expect(text).toContain("UNCONTROLLED WHEN PRINTED — printed 2026-12-01 09:00 UTC by Chetan");
    expect(text).not.toContain("DRAFT");
    // A new revision starts from the current file; replacing it is allowed only in the draft.
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: qm.documentId, changeType: "substantive", reason: "Rev 04" }));
    expect((await as(s, undefined, (c) => getRevision(c, next.revisionId))).sourceSha256).toBe(attached.sha256);
    await expect(as(s, s.author, (c) => attachRevisionFile(c, m.store, { revisionId: qm.revisionId, fileName: "x.pdf", contentType: "application/pdf", bytes }))).rejects.toThrow(/only a draft/);
  });

  it("refuses non-PDF files, empty or oversized files, structured documents and people who may not author", async () => {
    const s = await setupTenant(app, admin);
    const m = memoryStore();
    const qm = await as(s, s.author, (c) => createDocument(c, { typeCode: "QM", title: "Quality Manual" }));
    const attach = (userId: string, input: Partial<Parameters<typeof attachRevisionFile>[2]>) =>
      as(s, userId, (c) => attachRevisionFile(c, m.store, { revisionId: qm.revisionId, fileName: "f.pdf", contentType: "application/pdf", bytes: new Uint8Array(), ...input }));
    await expect(attach(s.author, { contentType: "application/msword", bytes: new TextEncoder().encode("doc") })).rejects.toThrow(/only PDF/);
    await expect(attach(s.author, { bytes: new TextEncoder().encode("not a pdf") })).rejects.toThrow(/not a PDF/);
    await expect(attach(s.author, { bytes: new Uint8Array(20 * 1024 * 1024 + 1).fill(37) })).rejects.toThrow(/at most 20 MB/);
    await expect(attach(s.outsider, { bytes: await samplePdf("x") })).rejects.toThrow(/permission denied/);
    const sop = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "S", department: "QA" }));
    await expect(as(s, s.author, (c) => attachRevisionFile(c, m.store, { revisionId: sop.revisionId, fileName: "f.pdf", contentType: "application/pdf", bytes: new Uint8Array() }))).rejects.toThrow(/written in the app/);
    await expect(as(s, s.author, (c) => revisionPdfForDownload(c, m.store, qm.revisionId, { userName: "a", at: new Date() }))).rejects.toThrow(/no file attached/);
  });
});
