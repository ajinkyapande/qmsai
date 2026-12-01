import { withTenant } from "@qms/kernel";
import { PDFDocument } from "pdf-lib";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { createDocument, getRevision, revisionHistory } from "../src/documents";
import { checkLegacyImport, importDocxIntoDraft, importLegacyDocument, parseSopDocx, type LegacyImport } from "../src/legacy";
import { adminPool, appPool, RGI_SOP_SECTIONS, setupTenant, verifier, type DocSetup } from "./helpers";
import { sopDocx } from "./docx-fixture";
import type { FileStore } from "@qms/kernel";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const secret = { password: "secret" };

function memoryStore(): FileStore {
  const objects = new Map<string, Uint8Array>();
  return {
    signedUploadUrl: async () => Promise.reject(new Error("unused")),
    signedDownloadUrl: async () => Promise.reject(new Error("unused")),
    head: async (p) => (objects.has(p) ? { size: (objects.get(p) as Uint8Array).length } : null),
    put: async (p, b) => void objects.set(p, b),
    get: async (p) => objects.get(p) as Uint8Array,
  };
}

async function signedScan(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Signed legacy copy", { x: 50, y: 700 });
  return pdf.save();
}

describe('@req("DOC-REQ-016") assisted import of a Word SOP', () => {
  it("reads header, sections, procedure steps, revision history and leftovers from the .docx", () => {
    const p = parseSopDocx(sopDocx(), RGI_SOP_SECTIONS);
    expect(p.header).toEqual({ docNumber: "EX-SOP-QA-009", revisionNo: 2, effectiveDate: "2026-01-02", revisionDueDate: "2028-01-01", title: "Cleanroom Gowning" });
    expect(p.sections.purpose).toEqual({ content: "To lay down the procedure for gowning." });
    expect(p.sections.definition).toEqual({ notApplicable: true });
    expect(p.sections.responsibility).toEqual({ content: "Responsibility: Production supervisor.\nAccountability: QA head." });
    expect(p.sections.procedure).toEqual({
      content: [
        { number: "7.1", text: "General Instructions:" },
        { number: "7.1.1", text: "Remove jewellery." },
        { number: "7.1.2", text: "Wash hands." },
      ],
    });
    expect(p.sections.calibrations).toEqual({ notApplicable: true });
    expect(p.sections.process_map).toEqual({ notApplicable: true });
    expect(p.sections.cross_reference).toEqual({ notApplicable: true });
    expect(p.sections.annexures).toEqual({ content: ["ANNEXURE I: Gowning checklist EX-SOP-QA-009-F01-00."] });
    expect(p.sections.abbreviations).toEqual({ content: ["SOP – Standard Operating Procedure.", "A stray paragraph before the history."] });
    expect(p.history).toEqual([
      { revisionNo: 0, effectiveDate: "2022-01-04", reason: "New issuance" },
      { revisionNo: 1, effectiveDate: "2024-01-03", reason: "No change, Periodic revision" },
      { revisionNo: 2, effectiveDate: "2026-01-02", reason: "No change, Periodic revision" },
    ]);
    expect(p.unmatched).toEqual([]);
  });

  it("copes with missing header fields, unknown headings and files that are not Word documents", () => {
    const p = parseSopDocx(
      sopDocx({
        header: ["Example Co.", "SOP No.: EX-SOP-QA-010", "Effective Date:", "31.12.2025", "Revision due date: soon"],
        body: [
          "Intro text",
          "PURPOSE:",
          "Why.",
          "SOMETHING ELSE:",
          "x",
          "7.9 Orphan step",
          "PROCEDURE:",
          "Before any step",
          "7.1 First step",
          "continued here",
          "ANNEXURES: NA",
          "REVISION HISTORY:",
          "Stray cell",
          "00",
          "03/01/2022",
          "New issuance",
          "01",
          "7.2.1 URS specified.",
          "Chart added.",
          "02",
          "20/05/2024",
          "No change",
        ],
      }),
      RGI_SOP_SECTIONS,
    );
    expect(p.header).toEqual({ docNumber: "EX-SOP-QA-010", revisionNo: null, effectiveDate: "2025-12-31", revisionDueDate: null, title: null });
    expect(p.unmatched).toEqual(["Intro text", "Before any step", "Stray cell"]);
    expect(p.sections.annexures).toEqual({ notApplicable: true });
    expect(p.sections.purpose).toEqual({ content: "Why.\nSOMETHING ELSE:\nx\n7.9 Orphan step" });
    expect(p.sections.procedure).toEqual({ content: [{ number: "7.1", text: "First step continued here" }] });
    expect(p.history).toEqual([
      { revisionNo: 0, effectiveDate: "2022-01-03", reason: "New issuance" },
      { revisionNo: 1, effectiveDate: null, reason: "7.2.1 URS specified. Chart added." },
      { revisionNo: 2, effectiveDate: "2024-05-20", reason: "No change" },
    ]);
    expect(() => parseSopDocx(new TextEncoder().encode("not a zip"), RGI_SOP_SECTIONS)).toThrow(/not a Word/);
  });

  it("fills the sections of a draft for the author to check", async () => {
    const s = await setupTenant(app, admin);
    const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Cleanroom Gowning", department: "QA" }));
    const result = await as(s, s.author, (c) => importDocxIntoDraft(c, { revisionId: d.revisionId, bytes: sopDocx() }));
    expect(result.filled.sort()).toEqual(["abbreviations", "annexures", "calibrations", "cross_reference", "definition", "health_safety", "material", "procedure", "process_map", "purpose", "reference", "responsibility", "scope"]);
    const rev = await as(s, undefined, (c) => getRevision(c, d.revisionId));
    expect(rev.sections.scope).toEqual({ content: "All cleanroom staff.", notApplicable: false });
    await expect(as(s, s.outsider, (c) => importDocxIntoDraft(c, { revisionId: d.revisionId, bytes: sopDocx() }))).rejects.toThrow(/permission denied/);
  });
});

function proposal(overrides: Partial<LegacyImport> = {}): LegacyImport {
  const p = parseSopDocx(sopDocx(), RGI_SOP_SECTIONS);
  return {
    typeCode: "SOP",
    department: "QA",
    title: "Cleanroom Gowning",
    docNumber: "EX-SOP-QA-009",
    current: { revisionNo: 2, effectiveDate: "2026-01-02", revisionDueDate: "2028-01-01" },
    history: p.history,
    sections: p.sections,
    ...overrides,
  };
}

describe('@req("DOC-REQ-097") data quality checks on import', () => {
  it("reports missing dates, duplicates, history mismatches, missing annexures, sections and signed copy", async () => {
    const s = await setupTenant(app, admin);
    expect((await as(s, s.docAdmin, (c) => checkLegacyImport(c, proposal(), { hasSignedCopy: true }))).map((i) => i.code)).toEqual(["missing_annexure"]);
    const bad = proposal({
      current: { revisionNo: 3, effectiveDate: null, revisionDueDate: null },
      history: [
        { revisionNo: 0, effectiveDate: "2022-01-04", reason: "New issuance" },
        { revisionNo: 0, effectiveDate: null, reason: "Typo" },
      ],
      sections: {},
    });
    const issues = await as(s, s.docAdmin, (c) => checkLegacyImport(c, bad, { hasSignedCopy: false }));
    expect(issues.map((i) => i.code)).toEqual(["missing_effective_date", "duplicate_revision", "history_mismatch", "missing_sections", "no_signed_copy"]);
    expect(issues.every((i) => i.message.length > 0)).toBe(true);
    await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Existing", department: "QA" }));
    const taken = (await admin.query<{ doc_number: string }>(`SELECT doc_number FROM doc.document WHERE tenant_id = $1`, [s.tenantId])).rows[0]!.doc_number;
    expect((await as(s, s.docAdmin, (c) => checkLegacyImport(c, proposal({ docNumber: taken }), { hasSignedCopy: true }))).map((i) => [i.code, i.blocking])).toContainEqual(["duplicate_number", true]);
    // A history that ends on another date than the header is a mismatch too.
    const dates = proposal({ current: { revisionNo: 2, effectiveDate: "2026-02-02", revisionDueDate: null } });
    expect((await as(s, s.docAdmin, (c) => checkLegacyImport(c, dates, { hasSignedCopy: true }))).map((i) => i.code)).toContain("history_mismatch");
  });
});

describe('@req("DOC-REQ-096") legacy import', () => {
  it("imports the recorded history as migrated revisions and makes the current one effective by a signed record", async () => {
    const s = await setupTenant(app, admin);
    const store = memoryStore();
    const scan = await signedScan();
    const imported = await as(s, s.docAdmin, (c) =>
      importLegacyDocument(c, verifier, store, {
        ...proposal(),
        legacyCopy: { fileName: "EX-SOP-QA-009 signed.pdf", bytes: scan },
        acceptedIssues: { missing_annexure: "Form F01 is imported separately" },
        reason: "Go-live migration; signed paper original in QA archive box 3",
        credentials: secret,
      }),
    );
    const rev = await as(s, undefined, (c) => getRevision(c, imported.revisionId));
    expect(rev).toMatchObject({ docNumber: "EX-SOP-QA-009", revisionNo: 2, status: "effective", changeType: "migrated", effectiveDate: "2026-01-02", revisionDueDate: "2028-01-01", trainingRequired: false });
    expect(rev.sections.purpose).toEqual({ content: "To lay down the procedure for gowning.", notApplicable: false });
    expect(await as(s, undefined, (c) => revisionHistory(c, imported.documentId))).toEqual([
      { revisionNo: 0, effectiveDate: "2022-01-04", reason: "New issuance", status: "superseded" },
      { revisionNo: 1, effectiveDate: "2024-01-03", reason: "No change, Periodic revision", status: "superseded" },
      { revisionNo: 2, effectiveDate: "2026-01-02", reason: "No change, Periodic revision", status: "effective" },
    ]);
    const rec = await admin.query(`SELECT accepted_issues, reason, legacy_file_id IS NOT NULL AS has_copy FROM doc.import_record WHERE revision_id = $1`, [imported.revisionId]);
    expect(rec.rows).toEqual([{ accepted_issues: { missing_annexure: "Form F01 is imported separately" }, reason: "Go-live migration; signed paper original in QA archive box 3", has_copy: true }]);
    const sig = await admin.query(`SELECT meaning FROM kernel.signature WHERE record_id = $1`, [imported.revisionId]);
    expect(sig.rows).toEqual([{ meaning: "Migrated — legacy approval evidence verified" }]);
    const pdf = await admin.query(`SELECT pdf_file_id IS NOT NULL AS stored FROM doc.revision WHERE id = $1`, [imported.revisionId]);
    expect(pdf.rows[0].stored).toBe(true);
    // A later new document of the same scheme never collides with the imported number.
    const later = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "New", department: "QA" }));
    expect(later.docNumber).not.toBe("EX-SOP-QA-009");
  });

  it("refuses unaccepted issues, blocking issues, missing reasons, bad signatures and non-admins", async () => {
    const s = await setupTenant(app, admin);
    const store = memoryStore();
    const go = (userId: string, input: Partial<Parameters<typeof importLegacyDocument>[3]>) =>
      as(s, userId, (c) => importLegacyDocument(c, verifier, store, { ...proposal(), acceptedIssues: {}, reason: "migration", credentials: secret, ...input }));
    await expect(go(s.docAdmin, {})).rejects.toThrow(/not accepted: missing_annexure, no_signed_copy/);
    await expect(go(s.docAdmin, { acceptedIssues: { missing_annexure: " ", no_signed_copy: "Q-047" } })).rejects.toThrow(/not accepted: missing_annexure/);
    const accepted = { missing_annexure: "later", no_signed_copy: "Q-047: originals in archive" };
    await expect(go(s.docAdmin, { acceptedIssues: accepted, reason: " " })).rejects.toThrow(/reason/);
    await expect(go(s.docAdmin, { acceptedIssues: accepted, credentials: { password: "bad" } })).rejects.toThrow(/e-signature rejected/);
    await expect(go(s.author, { acceptedIssues: accepted })).rejects.toThrow(/doc.admin/);
    const first = await go(s.docAdmin, { acceptedIssues: accepted });
    expect(first.docNumber).toBe("EX-SOP-QA-009");
    await expect(go(s.docAdmin, { acceptedIssues: { ...accepted, duplicate_number: "x" } })).rejects.toThrow(/cannot be accepted: duplicate_number/);
    // File-based legacy documents carry the signed copy as their file.
    const qm = await go(s.docAdmin, {
      typeCode: "QM",
      docNumber: "EX-QM-001",
      title: "Quality Manual",
      sections: {},
      history: [{ revisionNo: 3, effectiveDate: "2024-01-13", reason: "Annual update" }],
      current: { revisionNo: 3, effectiveDate: "2024-01-13", revisionDueDate: null },
      legacyCopy: { fileName: "QM.pdf", bytes: await signedScan() },
      acceptedIssues: {},
    });
    expect((await as(s, undefined, (c) => getRevision(c, qm.revisionId))).sourceSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('@req("DOC-REQ-016") @req("DOC-REQ-096") @req("DOC-REQ-097") import edge cases', () => {
  it("handles empty headers, NA where not allowed, unknown types and missing dates accepted with reasons", async () => {
    const bare = parseSopDocx(sopDocx({ header: ["SOP No.:"], body: ["", "PURPOSE:", "x"] }), RGI_SOP_SECTIONS);
    expect(bare.header).toEqual({ docNumber: null, revisionNo: null, effectiveDate: null, revisionDueDate: null, title: null });

    const s = await setupTenant(app, admin);
    const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "T", department: "QA" }));
    const naPurpose = sopDocx({ body: ["PURPOSE:", "NA", "SCOPE:", "Everyone."] });
    const result = await as(s, s.author, (c) => importDocxIntoDraft(c, { revisionId: d.revisionId, bytes: naPurpose }));
    expect(result.filled).toEqual(["scope"]);
    expect(result.skipped.map((x) => x.key)).toEqual(["purpose"]);

    await expect(as(s, s.docAdmin, (c) => checkLegacyImport(c, proposal({ typeCode: "NOPE" }), { hasSignedCopy: true }))).rejects.toThrow(/unknown document type/);

    // Dates missing everywhere and no entry for the current revision: accepted with reasons, imported with fallbacks.
    const thin = proposal({
      docNumber: "EX-SOP-QA-011",
      current: { revisionNo: 1, effectiveDate: null, revisionDueDate: null },
      history: [{ revisionNo: 0, effectiveDate: null, reason: "New issuance" }],
      sections: {},
    });
    const issues = await as(s, s.docAdmin, (c) => checkLegacyImport(c, thin, { hasSignedCopy: false }));
    const accepted = Object.fromEntries(issues.map((i) => [i.code, "Accepted for go-live; dates on paper originals"]));
    const imported = await as(s, s.docAdmin, (c) => importLegacyDocument(c, verifier, memoryStore(), { ...thin, acceptedIssues: accepted, reason: "Q-047 pending", credentials: secret }));
    const rev = await as(s, undefined, (c) => getRevision(c, imported.revisionId));
    expect(rev).toMatchObject({ revisionNo: 1, reason: "Migrated", effectiveDate: await (async () => (await admin.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]!.d)() });
    expect(rev.sections).toEqual({});
  });

  it("never hands out a number that an imported document already uses", async () => {
    const s = await setupTenant(app, admin);
    const accepted = { missing_annexure: "x", no_signed_copy: "x", missing_sections: "x" };
    const imp = (input: Partial<LegacyImport>) =>
      as(s, s.docAdmin, (c) => importLegacyDocument(c, verifier, memoryStore(), { ...proposal({ sections: {}, ...input }), acceptedIssues: accepted, reason: "migration", credentials: secret }));
    await imp({ docNumber: "RGI-SOP-QA-001" });
    await imp({ typeCode: "QM", department: null, docNumber: "RGI-QM-001", title: "QM" });
    expect((await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "New", department: "QA" }))).docNumber).toBe("RGI-SOP-QA-002");
    expect((await as(s, s.author, (c) => createDocument(c, { typeCode: "QM", title: "New QM" }))).docNumber).toBe("RGI-QM-002");
    // An annexure that exists in the system is not reported.
    await imp({ docNumber: "EX-SOP-QA-009-F01", title: "Gowning checklist" });
    expect((await as(s, s.docAdmin, (c) => checkLegacyImport(c, proposal({ docNumber: "EX-SOP-QA-020" }), { hasSignedCopy: true }))).map((i) => i.code)).toEqual([]);
  });
});
