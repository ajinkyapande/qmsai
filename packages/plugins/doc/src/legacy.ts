import { appendAuditEvent, publishEvent, signRecord, startWorkflow, storeGeneratedFile, type CredentialVerifier, type Credentials, type FileStore } from "@qms/kernel";
import { unzipSync } from "fflate";
import type pg from "pg";
import { computeRevisionDueDate } from "./actions";
import { getRevision, revisionSignedContent } from "./documents";
import { requireDocPermission, requirePermission } from "./permissions";
import { scheduleReview } from "./review-schedule";
import { saveSection } from "./sections";
import type { TemplateSection } from "./types";

export type ParsedSection = { content: unknown } | { notApplicable: true };

export interface ParsedSop {
  header: { docNumber: string | null; revisionNo: number | null; effectiveDate: string | null; revisionDueDate: string | null; title: string | null };
  sections: Record<string, ParsedSection>;
  history: { revisionNo: number; effectiveDate: string | null; reason: string }[];
  /** Text the parser could not place (before the first heading, or outside steps); shown to the author. */
  unmatched: string[];
}

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

function paragraphs(xml: string): string[] {
  const out: string[] = [];
  for (const p of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const text = tidy(decode([...p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join("")));
    if (text !== "") out.push(text);
  }
  return out;
}

/** dd/mm/yyyy (company practice) to yyyy-mm-dd; null when unreadable. */
function isoDate(s: string | null): string | null {
  const m = s === null ? null : /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s.trim());
  return m === null ? null : `${m[3]}-${(m[2] as string).padStart(2, "0")}-${(m[1] as string).padStart(2, "0")}`;
}

/** Value of a labelled header field: "Label: value" in one paragraph, or the label alone followed by the value. */
function field(paras: string[], label: RegExp): string | null {
  for (let i = 0; i < paras.length; i++) {
    const m = label.exec(paras[i] as string);
    if (m) return m[1] !== undefined && m[1].trim() !== "" ? m[1].trim() : (paras[i + 1] ?? null);
  }
  return null;
}

// Headings match the template ignoring case, punctuation and plural "s" (e.g. "PROCESS MAP(S) OR FLOW CHART").
const key = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").replace(/S/g, "");
const HISTORY = key("Revision history");
const isHeading = (p: string) => p.length < 60 && (p.endsWith(":") || p === p.toUpperCase());

/**
 * Reads an SOP written in the company's Word template (DOC-REQ-016): header fields, sections matched to the tenant
 * template ("NA" = not applicable, numbered procedure steps, list items), and the revision history table.
 */
export function parseSopDocx(bytes: Uint8Array, template: TemplateSection[]): ParsedSop {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("this is not a Word (.docx) file");
  }
  const text = (name: string) => new TextDecoder().decode(files[name]);
  const header = Object.keys(files).filter((n) => /^word\/header\d*\.xml$/.test(n)).sort().flatMap((n) => paragraphs(text(n)));
  const body = paragraphs(text("word/document.xml"));
  const rev = field(header, /^SOP No\.?\s*:?\s*(.*)$/i);
  const revisionNo = field(header, /^Revision No\.?\s*:?\s*(.*)$/i);

  const byKey = new Map(template.map((t) => [key(t.heading), t] as const));
  const buckets = new Map<string, string[]>();
  const history: string[] = [];
  const unmatched: string[] = [];
  let current: string | null = null;
  for (const raw of body) {
    if (/^[\s:.\-–]*$/.test(raw)) continue;
    // A heading may carry its content on the same line, e.g. "ANNEXURES: NA".
    const colon = raw.indexOf(":");
    const head = colon > 0 ? raw.slice(0, colon) : raw;
    const rest = colon > 0 ? raw.slice(colon + 1).trim() : "";
    const k = key(head);
    const isHead = (rest === "" ? isHeading(raw) : head === head.toUpperCase()) && (byKey.has(k) || k === HISTORY);
    if (isHead) {
      current = k === HISTORY ? HISTORY : (byKey.get(k) as TemplateSection).key;
      if (rest === "") continue;
    }
    const p = isHead ? rest : raw;
    if (current === null) unmatched.push(p);
    else if (current === HISTORY) history.push(p);
    else buckets.set(current, [...(buckets.get(current) ?? []), p]);
  }

  const sections: Record<string, ParsedSection> = {};
  for (const t of template) {
    const lines = buckets.get(t.key);
    if (lines === undefined) continue;
    if (lines.length === 1 && /^(NA|N\/A|not applicable)\.?$/i.test(lines[0] as string)) {
      sections[t.key] = { notApplicable: true };
    } else if (t.contentType === "list") {
      sections[t.key] = { content: lines };
    } else if (t.contentType === "procedure") {
      const steps: { number: string; text: string }[] = [];
      for (const line of lines) {
        const m = /^(\d+(?:\.\d+)+)\.?\s*(.*)$/.exec(line);
        const last = steps.at(-1);
        if (m) steps.push({ number: m[1] as string, text: m[2] as string });
        else if (last) last.text = `${last.text} ${line}`;
        else unmatched.push(line);
      }
      sections[t.key] = { content: steps };
    } else {
      sections[t.key] = { content: lines.join("\n") };
    }
  }

  // History rows start with a revision number; a date may be missing; a reason may span several lines.
  const cells = history.filter((c) => !/^(version|revision|rev)\.?\s*(no\.?)?$|^effective date$|^reason/i.test(c));
  const rows: { revisionNo: number; effectiveDate: string | null; reason: string[] }[] = [];
  for (const cell of cells) {
    const row = rows.at(-1);
    if (/^\d{1,2}$/.test(cell)) rows.push({ revisionNo: Number(cell), effectiveDate: null, reason: [] });
    else if (row !== undefined && row.effectiveDate === null && row.reason.length === 0 && isoDate(cell) !== null) row.effectiveDate = isoDate(cell);
    else if (row !== undefined) row.reason.push(cell);
    else unmatched.push(cell);
  }
  const entries: ParsedSop["history"] = rows.map((r) => ({ revisionNo: r.revisionNo, effectiveDate: r.effectiveDate, reason: r.reason.join(" ") }));
  return {
    header: {
      docNumber: rev,
      revisionNo: revisionNo === null ? null : Number(revisionNo),
      effectiveDate: isoDate(field(header, /^Effective Date\s*:?\s*(.*)$/i)),
      revisionDueDate: isoDate(field(header, /^Revision due(?: on| date)?\s*:?\s*(.*)$/i)),
      title: field(header, /^TITLE\s*:\s*(.*)$/i),
    },
    sections,
    history: entries,
    unmatched,
  };
}

/**
 * Fills the sections of a draft from a Word SOP for the author to check before review (DOC-REQ-016). Sections the
 * template does not allow as parsed (e.g. "NA" where not allowed) are skipped and reported.
 */
export async function importDocxIntoDraft(
  client: pg.ClientBase,
  input: { revisionId: string; bytes: Uint8Array },
): Promise<{ filled: string[]; skipped: { key: string; error: string }[]; unmatched: string[] }> {
  const rev = await getRevision(client, input.revisionId);
  await requireDocPermission(client, "doc.revision.author", { typeCode: rev.typeCode, department: rev.department });
  const parsed = parseSopDocx(input.bytes, rev.templateSections);
  let lock = rev.lockVersion;
  const filled: string[] = [];
  const skipped: { key: string; error: string }[] = [];
  for (const [sectionKey, value] of Object.entries(parsed.sections)) {
    try {
      lock = await saveSection(client, { revisionId: rev.revisionId, sectionKey, ...value, expectedLockVersion: lock });
      filled.push(sectionKey);
    } catch (e) {
      skipped.push({ key: sectionKey, error: (e as Error).message });
    }
  }
  return { filled, skipped, unmatched: parsed.unmatched };
}

export interface LegacyImport {
  typeCode: string;
  /** null for document types without department (e.g. the Quality Manual). */
  department?: string | null;
  title: string;
  docNumber: string;
  current: { revisionNo: number; effectiveDate: string | null; revisionDueDate: string | null };
  history: { revisionNo: number; effectiveDate: string | null; reason: string }[];
  sections: Record<string, ParsedSection>;
}

export interface ImportIssue {
  code: "missing_effective_date" | "duplicate_number" | "duplicate_revision" | "history_mismatch" | "missing_annexure" | "missing_sections" | "no_signed_copy";
  message: string;
  /** Blocking issues cannot be accepted; they must be fixed. */
  blocking: boolean;
}

async function templateOf(client: pg.ClientBase, typeCode: string): Promise<{ mode: "structured" | "file"; templateKey: string | null; version: number | null; sections: TemplateSection[] }> {
  const { rows } = await client.query<{ authoring_mode: "structured" | "file"; template_key: string | null; version: number | null; sections: TemplateSection[] | null }>(
    `SELECT t.authoring_mode, t.template_key, tpl.version, tpl.sections
       FROM doc.document_type t
       LEFT JOIN LATERAL (SELECT version, sections FROM doc.template WHERE key = t.template_key ORDER BY version DESC LIMIT 1) tpl ON true
      WHERE t.code = $1`,
    [typeCode],
  );
  const t = rows[0];
  if (t === undefined) throw new Error(`unknown document type "${typeCode}"`);
  return { mode: t.authoring_mode, templateKey: t.template_key, version: t.version, sections: t.sections ?? [] };
}

/** Data quality checks before a legacy import (DOC-REQ-097). Read-only. */
export async function checkLegacyImport(client: pg.ClientBase, p: LegacyImport, options: { hasSignedCopy: boolean }): Promise<ImportIssue[]> {
  const issues: ImportIssue[] = [];
  const add = (code: ImportIssue["code"], message: string, blocking = false) => issues.push({ code, message, blocking });
  const tpl = await templateOf(client, p.typeCode);
  if (p.current.effectiveDate === null || p.history.some((h) => h.effectiveDate === null)) add("missing_effective_date", "an effective date is missing in the header or the revision history");
  const taken = await client.query(`SELECT 1 FROM doc.document WHERE doc_number = $1`, [p.docNumber]);
  if ((taken.rowCount as number) > 0) add("duplicate_number", `${p.docNumber} already exists`, true);
  const numbers = p.history.map((h) => h.revisionNo);
  if (new Set(numbers).size !== numbers.length) add("duplicate_revision", "the revision history lists a revision number twice");
  const last = [...p.history].sort((a, b) => a.revisionNo - b.revisionNo).at(-1);
  if (last === undefined || last.revisionNo !== p.current.revisionNo || (p.current.effectiveDate !== null && last.effectiveDate !== p.current.effectiveDate)) {
    add("history_mismatch", "the last revision in the history does not match the header (revision or effective date)");
  }
  const annexText = JSON.stringify(p.sections.annexures ?? "");
  const forms = [...new Set([...annexText.matchAll(/([A-Z0-9]+(?:-[A-Z0-9]+)*-F\d{2})(?:-\d{2})?/g)].map((m) => m[1] as string))];
  for (const form of forms) {
    const found = await client.query(`SELECT 1 FROM doc.document WHERE doc_number = $1`, [form]);
    if (found.rowCount === 0) add("missing_annexure", `annexure ${form} is not in the system`);
  }
  if (tpl.mode === "structured") {
    const missing = tpl.sections.filter((s) => s.required && p.sections[s.key] === undefined).map((s) => s.key);
    if (missing.length > 0) add("missing_sections", `required sections missing: ${missing.join(", ")}`);
  }
  if (!options.hasSignedCopy) add("no_signed_copy", "no signed legacy copy is attached (Q-047)");
  return issues;
}

/**
 * Imports an existing document with its recorded history (DOC-REQ-096): earlier revisions as "migrated" superseded
 * revisions, the current one effective through a signed migration record. Every data-quality issue must be accepted
 * with a reason; blocking ones refuse the import. Needs doc.admin and an e-signature. Audited.
 */
export async function importLegacyDocument(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  store: FileStore,
  input: LegacyImport & { legacyCopy?: { fileName: string; bytes: Uint8Array }; acceptedIssues: Record<string, string>; reason: string; credentials: Credentials },
): Promise<{ documentId: string; revisionId: string; docNumber: string }> {
  const userId = await requirePermission(client, "doc.admin");
  const issues = await checkLegacyImport(client, input, { hasSignedCopy: input.legacyCopy !== undefined });
  const blocking = issues.filter((i) => i.blocking).map((i) => i.code);
  if (blocking.length > 0) throw new Error(`these issues cannot be accepted: ${blocking.join(", ")}`);
  const open = issues.filter((i) => !(input.acceptedIssues[i.code]?.trim())).map((i) => i.code);
  if (open.length > 0) throw new Error(`issues not accepted: ${open.join(", ")}; accept each with a reason or fix the data`);
  const reason = input.reason.trim();
  if (reason === "") throw new Error("a reason is required: how is legacy approval evidenced? (Q-047)");
  const tpl = await templateOf(client, input.typeCode);

  const doc = await client.query<{ id: string }>(
    `INSERT INTO doc.document (tenant_id, doc_number, type_code, title, department, owner_user_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5) RETURNING id`,
    [input.docNumber, input.typeCode, input.title, input.department ?? null, userId],
  );
  const documentId = (doc.rows as [{ id: string }])[0].id;
  const today = (await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]?.d as string;
  const effectiveDate = input.current.effectiveDate ?? today;

  // Earlier revisions as recorded (last entry wins on a duplicate number; a missing date takes the next known one).
  const past = [...new Map(input.history.filter((h) => h.revisionNo < input.current.revisionNo).map((h) => [h.revisionNo, h])).values()].sort((a, b) => a.revisionNo - b.revisionNo);
  for (const [i, h] of past.entries()) {
    const ended = past[i + 1]?.effectiveDate ?? effectiveDate;
    await client.query(
      `INSERT INTO doc.revision (tenant_id, document_id, revision_no, status, change_type, reason, template_key, template_version, training_required,
                                 effective_date, ended_on, created_by)
       VALUES (kernel.current_tenant_id(), $1, $2, 'superseded', 'migrated', $3, $4, $5, false, $6, $7, $8)`,
      [documentId, h.revisionNo, h.reason, tpl.templateKey, tpl.version, h.effectiveDate ?? ended, ended, userId],
    );
  }

  const currentReason = input.history.find((h) => h.revisionNo === input.current.revisionNo)?.reason ?? "Migrated";
  const ins = await client.query<{ id: string }>(
    `INSERT INTO doc.revision (tenant_id, document_id, revision_no, status, change_type, reason, template_key, template_version, training_required, created_by)
     VALUES (kernel.current_tenant_id(), $1, $2, 'draft', 'migrated', $3, $4, $5, false, $6) RETURNING id`,
    [documentId, input.current.revisionNo, currentReason, tpl.templateKey, tpl.version, userId],
  );
  const revisionId = (ins.rows as [{ id: string }])[0].id;
  for (const s of tpl.sections) {
    const v = input.sections[s.key];
    if (v === undefined) continue;
    await client.query(
      `INSERT INTO doc.section_content (tenant_id, revision_id, section_key, content, not_applicable) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)`,
      [revisionId, s.key, "content" in v ? JSON.stringify(v.content) : null, !("content" in v)],
    );
  }
  let legacyFile: { fileId: string; sha256: string } | null = null;
  if (input.legacyCopy !== undefined) {
    legacyFile = await storeGeneratedFile(
      client,
      store,
      { plugin: "doc", recordType: "revision-legacy", recordId: revisionId, fileName: input.legacyCopy.fileName, contentType: "application/pdf" },
      input.legacyCopy.bytes,
    );
    if (tpl.mode === "file") await client.query(`UPDATE doc.revision SET source_file_id = $2, source_sha256 = $3 WHERE id = $1`, [revisionId, legacyFile.fileId, legacyFile.sha256]);
  }
  const review = await client.query<{ review_interval_months: number; review_offset_days: number }>(`SELECT review_interval_months, review_offset_days FROM doc.document_type WHERE code = $1`, [input.typeCode]);
  const r = (review.rows as [{ review_interval_months: number; review_offset_days: number }])[0];
  const dueDate = input.current.revisionDueDate ?? computeRevisionDueDate(effectiveDate, r.review_interval_months, r.review_offset_days);
  const workflow = await startWorkflow(client, { workflowKey: "doc.revision", recordType: "doc.revision", recordId: revisionId, startAt: { state: "approved", reason: `Legacy import: ${reason}` } });
  await client.query(
    `UPDATE doc.revision SET status = 'effective', effective_date = $2, revision_due_date = $3, workflow_instance_id = $4, pdf_file_id = $5, pdf_sha256 = $6 WHERE id = $1`,
    [revisionId, effectiveDate, dueDate, workflow.id, legacyFile?.fileId ?? null, legacyFile?.sha256 ?? null],
  );
  const rev = await getRevision(client, revisionId);
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Migrated — legacy approval evidence verified",
    reason,
    recordType: "doc.revision",
    recordId: revisionId,
    recordVersion: rev.revisionNo,
    content: { ...(await revisionSignedContent(client, revisionId)), acceptedIssues: input.acceptedIssues, legacySha256: legacyFile?.sha256 ?? null },
  });
  if (!signed.ok) throw new Error(`e-signature rejected: ${signed.reason}`);
  await client.query(
    `INSERT INTO doc.import_record (tenant_id, document_id, revision_id, accepted_issues, reason, legacy_file_id, signature_id, imported_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7)`,
    [documentId, revisionId, JSON.stringify(Object.fromEntries(issues.map((i) => [i.code, (input.acceptedIssues[i.code] as string).trim()]))), reason, legacyFile?.fileId ?? null, signed.signatureId, userId],
  );
  await scheduleReview(client, rev, dueDate);
  await publishEvent(client, {
    type: "doc.revision.effective",
    version: 1,
    payload: { documentId, docNumber: rev.docNumber, revisionId, revisionNo: rev.revisionNo, documentTypeCode: rev.typeCode, department: rev.department, changeType: "migrated", trainingRequired: false, effectiveDate, previousRevisionId: null },
  });
  await appendAuditEvent(client, {
    action: "doc.document.imported",
    recordType: "doc.document",
    recordId: documentId,
    after: { docNumber: input.docNumber, revisionNo: rev.revisionNo, history: past.length, acceptedIssues: issues.map((i) => i.code) },
    reason,
  });
  return { documentId, revisionId, docNumber: input.docNumber };
}
