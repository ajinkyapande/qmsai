import { Document, Font, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { appendAuditEvent, readStoredFile, storeGeneratedFile, withTenant, type FileStore } from "@qms/kernel";
import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type pg from "pg";
import { createElement as h, type ReactElement } from "react";
import { z } from "zod";
import { viewRevision } from "./access";
import { getRevision, revisionHistory, type RevisionView } from "./documents";
import { requirePermission } from "./permissions";

const Layout = z.object({
  companyName: z.string().trim(),
  confidentialityNote: z.string().trim(),
  /** Form number printed in the footer, per document type code (e.g. SOP → RGI-SOP-QA-001-F01-00). */
  formNumbers: z.record(z.string(), z.string().trim()),
});

/** Sets the tenant's PDF layout data (DOC-REQ-060). Needs doc.admin. Audited. */
export async function configureLayout(client: pg.ClientBase, input: z.input<typeof Layout>): Promise<void> {
  await requirePermission(client, "doc.admin");
  const l = Layout.parse(input);
  await client.query(`UPDATE doc.settings SET company_name = $1, confidentiality_note = $2`, [l.companyName || null, l.confidentialityNote || null]);
  for (const [code, form] of Object.entries(l.formNumbers)) {
    const r = await client.query(`UPDATE doc.document_type SET layout_form_number = $2 WHERE code = $1`, [code, form || null]);
    if (r.rowCount === 0) throw new Error(`unknown document type ${code}`);
  }
  await appendAuditEvent(client, { action: "doc.settings.layout", recordType: "doc.settings", recordId: "layout", after: l });
}

// Never split words: document numbers and signature meanings must print exactly as recorded.
Font.registerHyphenationCallback((word) => [word]);

const rev2 = (n: number) => String(n).padStart(2, "0");
const APPROVED_STATES = ["approved", "effective", "superseded", "obsolete"];
const SIGN_OFF = [
  { action: "submit", label: "Prepared by" },
  { action: "check", label: "Checked by" },
  { action: "approve", label: "Approved by" },
] as const;

const s = StyleSheet.create({
  page: { paddingTop: 108, paddingBottom: 64, paddingHorizontal: 40, fontSize: 10, fontFamily: "Helvetica", color: "#1c2430" },
  header: { position: "absolute", top: 28, left: 40, right: 40, borderWidth: 1, borderColor: "#5b6b7d" },
  headRow: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#5b6b7d" },
  headCell: { flex: 1, padding: 4, borderRightWidth: 1, borderColor: "#5b6b7d", fontSize: 8 },
  company: { padding: 5, fontSize: 11, fontWeight: "bold", textAlign: "center", borderBottomWidth: 1, borderColor: "#5b6b7d" },
  title: { padding: 5, fontSize: 12, fontWeight: "bold", textAlign: "center" },
  section: { marginBottom: 9 },
  heading: { fontWeight: "bold", fontSize: 11, marginBottom: 3 },
  na: { fontStyle: "italic", color: "#5b6b7d" },
  item: { marginLeft: 12, marginBottom: 2 },
  table: { borderWidth: 1, borderColor: "#5b6b7d" },
  row: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#c9d3de" },
  cell: { flex: 1, padding: 4, fontSize: 9 },
  cellHead: { flex: 1, padding: 4, fontSize: 9, fontWeight: "bold", backgroundColor: "#eef3f8" },
  draft: { position: "absolute", top: 330, left: 60, fontSize: 46, color: "#d64545", opacity: 0.18, transform: "rotate(-30deg)" },
  footer: { position: "absolute", bottom: 26, left: 40, right: 40, fontSize: 7.5, color: "#5b6b7d", flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: "#c9d3de", paddingTop: 4 },
});

function sectionBody(contentType: string, value: { content: unknown; notApplicable: boolean } | undefined): ReactElement {
  if (value === undefined || value.notApplicable) return h(Text, { style: s.na }, value === undefined ? "—" : "Not applicable");
  if (contentType === "list") return h(View, null, ...(value.content as string[]).map((line, i) => h(Text, { key: i, style: s.item }, `• ${line}`)));
  if (contentType === "procedure") {
    return h(View, null, ...(value.content as { number: string; text: string }[]).map((st, i) => h(Text, { key: i, style: s.item }, `${st.number} ${st.text}`)));
  }
  return h(Text, null, String(value.content));
}

interface SignOff {
  label: string;
  name: string;
  meaning: string;
  at: string;
}

async function loadPrintData(client: pg.ClientBase, rev: RevisionView) {
  const settings = await client.query<{ company_name: string | null; confidentiality_note: string | null }>(`SELECT company_name, confidentiality_note FROM doc.settings`);
  const type = await client.query<{ layout_form_number: string | null }>(`SELECT layout_form_number FROM doc.document_type WHERE code = $1`, [rev.typeCode]);
  const steps = await client.query<{ action: string; display_name: string; meaning: string; signed_at: Date }>(
    `SELECT st.action, u.display_name, sg.meaning, sg.signed_at FROM kernel.workflow_step st
       JOIN kernel.signature sg ON sg.id = st.signature_id JOIN kernel.app_user u ON u.id = st.actor_user_id
      WHERE st.instance_id = $1 ORDER BY st.seq`,
    [rev.workflowInstanceId],
  );
  const signOff: SignOff[] = SIGN_OFF.flatMap(({ action, label }) => {
    const step = steps.rows.filter((r) => r.action === action).at(-1);
    return step ? [{ label, name: step.display_name, meaning: step.meaning, at: `${step.signed_at.toISOString().slice(0, 16).replace("T", " ")} UTC` }] : [];
  });
  const history = (await revisionHistory(client, rev.documentId)).filter((r) => r.revisionNo <= rev.revisionNo);
  if (APPROVED_STATES.includes(rev.status) && !history.some((r) => r.revisionNo === rev.revisionNo)) {
    history.push({ revisionNo: rev.revisionNo, effectiveDate: rev.effectiveDate as string, reason: rev.changeType === "new" ? "New issuance" : (rev.reason as string), status: rev.status });
  }
  return {
    company: settings.rows[0]?.company_name ?? "",
    note: settings.rows[0]?.confidentiality_note ?? "",
    formNumber: type.rows[0]?.layout_form_number ?? "",
    signOff,
    history,
  };
}

/**
 * Renders a structured revision in the tenant layout (DOC-REQ-060): header block on every page, numbered template
 * sections ("Not applicable" printed as such), generated revision history, Prepared / Checked / Approved sign-off from
 * the e-signatures, footer with form number and confidentiality note. Revisions not yet approved carry a DRAFT mark.
 */
export async function renderRevisionPdf(client: pg.ClientBase, revisionId: string): Promise<Uint8Array> {
  const rev = await getRevision(client, revisionId);
  if (rev.authoringMode !== "structured") throw new Error("file-based documents are uploaded as PDF, not rendered");
  const data = await loadPrintData(client, rev);
  const approved = APPROVED_STATES.includes(rev.status);
  const cell = (label: string, value: string) => h(Text, { style: s.headCell }, `${label} ${value}`);

  const header = h(
    View,
    { style: s.header, fixed: true },
    h(Text, { style: s.company }, data.company || " "),
    h(
      View,
      { style: s.headRow },
      h(Text, { style: { ...s.headCell, flex: 1.5 } }, `Document no. ${rev.docNumber}`),
      cell("Revision", rev2(rev.revisionNo)),
      cell("Effective date", rev.effectiveDate ?? "Not yet effective"),
      cell("Revision due", rev.revisionDueDate ?? "—"),
      h(Text, { style: s.headCell, render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) => `Page ${pageNumber} of ${totalPages}` }),
    ),
    h(Text, { style: s.title }, rev.title),
  );
  const sections = rev.templateSections.map((sec) =>
    h(View, { key: sec.key, style: s.section, wrap: true }, h(Text, { style: s.heading }, `${sec.number} ${sec.heading}`), sectionBody(sec.contentType, rev.sections[sec.key])),
  );
  const historyNo = rev.templateSections.length + 1;
  const historyTable = h(
    View,
    { style: s.section },
    h(Text, { style: s.heading }, `${historyNo} Revision history`),
    h(
      View,
      { style: s.table },
      h(View, { style: s.row }, h(Text, { style: s.cellHead }, "Revision"), h(Text, { style: s.cellHead }, "Effective date"), h(Text, { style: s.cellHead }, "Reason for change")),
      ...data.history.map((r) =>
        h(View, { key: r.revisionNo, style: s.row }, h(Text, { style: s.cell }, `Revision ${rev2(r.revisionNo)}`), h(Text, { style: s.cell }, r.effectiveDate), h(Text, { style: s.cell }, r.reason)),
      ),
    ),
  );
  const signOff = h(
    View,
    { style: s.section, wrap: false },
    h(Text, { style: s.heading }, "Approval"),
    h(
      View,
      { style: s.table },
      h(View, { style: s.row }, h(Text, { style: s.cellHead }, " "), h(Text, { style: s.cellHead }, "Name"), h(Text, { style: s.cellHead }, "Signature meaning"), h(Text, { style: s.cellHead }, "Date / time")),
      ...data.signOff.map((so) =>
        h(View, { key: so.label, style: s.row }, h(Text, { style: s.cellHead }, so.label), h(Text, { style: s.cell }, so.name), h(Text, { style: s.cell }, so.meaning), h(Text, { style: s.cell }, so.at)),
      ),
    ),
    h(Text, { style: { fontSize: 7.5, color: "#5b6b7d", marginTop: 3 } }, "Electronic signatures: each was given by re-entering the signer's password and is bound to this revision's content."),
  );
  const footer = h(
    View,
    { style: s.footer, fixed: true },
    h(Text, null, data.formNumber),
    h(Text, { style: { maxWidth: 330, textAlign: "center" } }, data.note),
    h(Text, null, `${rev.docNumber} Rev ${rev2(rev.revisionNo)}`),
  );
  const draftMark = approved ? null : h(Text, { style: s.draft, fixed: true }, "DRAFT — NOT APPROVED");
  const doc = h(
    Document,
    { title: `${rev.docNumber} Rev ${rev2(rev.revisionNo)} ${rev.title}`, author: data.company, creator: "QMS", producer: "QMS" },
    h(Page, { size: "A4", style: s.page }, header, draftMark, ...sections, historyTable, signOff, footer),
  );
  return new Uint8Array(await renderToBuffer(doc as Parameters<typeof renderToBuffer>[0]));
}

/**
 * Renders and stores the approved PDF of a revision once (DOC-REQ-061), as a server-generated file with its SHA-256.
 * Idempotent: an already stored PDF is never re-rendered. Runs as a job (no signed-in user needed).
 */
export async function storeApprovedPdf(
  pool: pg.Pool,
  tenantId: string,
  store: FileStore,
  revisionId: string,
): Promise<{ fileId: string; sha256: string; created: boolean }> {
  return withTenant(pool, { tenantId }, async (c) => {
    const { rows } = await c.query<{ status: string; pdf_file_id: string | null; pdf_sha256: string | null }>(
      `SELECT status, pdf_file_id, pdf_sha256 FROM doc.revision WHERE id = $1 FOR UPDATE`,
      [revisionId],
    );
    const row = rows[0];
    if (row === undefined || !APPROVED_STATES.includes(row.status)) throw new Error("only approved revisions have a stored PDF");
    if (row.pdf_file_id !== null) return { fileId: row.pdf_file_id, sha256: row.pdf_sha256 as string, created: false };
    const rev = await getRevision(c, revisionId);
    if (rev.authoringMode === "file") {
      // DOC-REQ-013: the approved copy of a file-based document is its signed upload.
      await c.query(`UPDATE doc.revision SET pdf_file_id = source_file_id, pdf_sha256 = source_sha256 WHERE id = $1`, [revisionId]);
      await appendAuditEvent(c, { action: "doc.revision.pdf_stored", recordType: "doc.revision", recordId: revisionId, recordVersion: rev.revisionNo, after: { fileId: rev.sourceFileId, sha256: rev.sourceSha256 } });
      return { fileId: rev.sourceFileId as string, sha256: rev.sourceSha256 as string, created: true };
    }
    const bytes = await renderRevisionPdf(c, revisionId);
    const stored = await storeGeneratedFile(
      c,
      store,
      { plugin: "doc", recordType: "revision", recordId: revisionId, fileName: `${rev.docNumber} Rev ${rev2(rev.revisionNo)}.pdf`, contentType: "application/pdf" },
      bytes,
    );
    await c.query(`UPDATE doc.revision SET pdf_file_id = $2, pdf_sha256 = $3 WHERE id = $1`, [revisionId, stored.fileId, stored.sha256]);
    await appendAuditEvent(c, { action: "doc.revision.pdf_stored", recordType: "doc.revision", recordId: revisionId, recordVersion: rev.revisionNo, after: stored });
    return { ...stored, created: true };
  });
}

const WATERMARK: Record<string, string> = { superseded: "SUPERSEDED", obsolete: "OBSOLETE", withdrawn: "WITHDRAWN" };

/**
 * The copy a user downloads or prints (DOC-REQ-054, 061, 062): the stored approved PDF (hash-checked) or, before
 * approval, a fresh draft render; every page stamped "UNCONTROLLED WHEN PRINTED" with time and user, and a diagonal
 * SUPERSEDED / OBSOLETE / WITHDRAWN watermark when the revision is no longer current. Audited.
 */
export async function revisionPdfForDownload(
  client: pg.ClientBase,
  store: FileStore,
  revisionId: string,
  who: { userName: string; at: Date },
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const rev = await viewRevision(client, revisionId); // DOC-REQ-050: same access rules as the page
  const { rows } = await client.query<{ pdf_file_id: string | null }>(`SELECT pdf_file_id FROM doc.revision WHERE id = $1`, [revisionId]);
  const fileId = (rows as [{ pdf_file_id: string | null }])[0].pdf_file_id;
  let source: Uint8Array;
  if (APPROVED_STATES.includes(rev.status)) {
    if (fileId === null) throw new Error("the approved PDF is not stored yet; try again in a minute");
    source = await readStoredFile(client, store, fileId);
  } else if (rev.authoringMode === "file") {
    if (rev.sourceFileId === null) throw new Error("no file attached to this draft yet");
    source = await readStoredFile(client, store, rev.sourceFileId);
  } else {
    source = await renderRevisionPdf(client, revisionId);
  }
  const pdf = await PDFDocument.load(source);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const stamp = `UNCONTROLLED WHEN PRINTED — printed ${who.at.toISOString().slice(0, 16).replace("T", " ")} UTC by ${who.userName}`;
  // Structured drafts carry their DRAFT mark from rendering; uploaded drafts get it here.
  const mark = WATERMARK[rev.status] ?? (rev.authoringMode === "file" && !APPROVED_STATES.includes(rev.status) ? "DRAFT — NOT APPROVED" : undefined);
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    page.drawText(stamp, { x: 40, y: height - 20, size: 7.5, font, color: rgb(0.75, 0.1, 0.1) });
    if (mark !== undefined) {
      // Diagonal, sized so the whole word fits on the page.
      const size = Math.min(72, (width * 0.85) / (font.widthOfTextAtSize(mark, 1) * Math.cos(Math.PI / 5)));
      page.drawText(mark, { x: width * 0.08, y: height * 0.3, size, font, color: rgb(0.8, 0.1, 0.1), opacity: 0.22, rotate: degrees(35) });
    }
  }
  await appendAuditEvent(client, {
    action: "doc.revision.pdf_downloaded",
    recordType: "doc.revision",
    recordId: revisionId,
    recordVersion: rev.revisionNo,
    after: { status: rev.status, stamped: stamp, watermark: mark ?? null },
  });
  return { bytes: await pdf.save(), fileName: `${rev.docNumber} Rev ${rev2(rev.revisionNo)}.pdf` };
}
