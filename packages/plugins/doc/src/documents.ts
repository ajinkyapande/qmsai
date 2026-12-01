import { appendAuditEvent, nextNumber, startWorkflow, type FormSchema } from "@qms/kernel";
import type pg from "pg";
import { requireDocPermission, requirePermission } from "./permissions";
import type { TemplateSection } from "./types";

export interface SectionValue {
  content: unknown;
  notApplicable: boolean;
}

export interface RevisionLink {
  type: "annexure" | "reference" | "cross_reference";
  targetDocumentId: string;
  targetDocNumber: string;
}

export interface RevisionView {
  revisionId: string;
  documentId: string;
  docNumber: string;
  title: string;
  typeCode: string;
  department: string | null;
  authoringMode: "structured" | "file";
  revisionNo: number;
  status: string;
  changeType: "new" | "substantive" | "periodic_no_change" | "migrated";
  reason: string | null;
  changedSections: string[];
  trainingRequired: boolean;
  templateKey: string | null;
  templateVersion: number | null;
  templateSections: TemplateSection[];
  effectiveDate: string | null;
  revisionDueDate: string | null;
  lockVersion: number;
  workflowInstanceId: string;
  reviewIntervalMonths: number;
  reviewOffsetDays: number;
  sections: Record<string, SectionValue>;
  links: RevisionLink[];
  /** Number as printed: forms add their revision, e.g. RGI-SOP-SCM-007-F01-00 (DOC-REQ-003). */
  displayNumber: string;
  /** File-based documents: the attached PDF (DOC-REQ-013). */
  sourceFileId: string | null;
  sourceSha256: string | null;
  /** Forms: the field schema of this revision, versioned with it (DOC-REQ-071). */
  formSchema: FormSchema | null;
}

interface RevisionRow {
  id: string;
  document_id: string;
  doc_number: string;
  title: string;
  type_code: string;
  department: string | null;
  authoring_mode: "structured" | "file";
  revision_no: number;
  status: string;
  change_type: RevisionView["changeType"];
  reason: string | null;
  changed_sections: string[];
  training_required: boolean;
  template_key: string | null;
  template_version: number | null;
  template_sections: TemplateSection[] | null;
  effective_date: string | null;
  revision_due_date: string | null;
  lock_version: number;
  workflow_instance_id: string;
  review_interval_months: number;
  review_offset_days: number;
  source_file_id: string | null;
  source_sha256: string | null;
  form_numbering: boolean;
  form_schema: FormSchema | null;
}

/** Reads a revision with its document, type, template, sections and links. `forUpdate` locks the revision row. */
export async function getRevision(client: pg.ClientBase, revisionId: string, forUpdate = false): Promise<RevisionView> {
  const { rows } = await client.query<RevisionRow>(
    `SELECT r.id, r.document_id, d.doc_number, d.title, d.type_code, d.department, t.authoring_mode, r.revision_no, r.status,
            r.change_type, r.reason, r.changed_sections, r.training_required, r.template_key, r.template_version,
            tpl.sections AS template_sections,
            to_char(r.effective_date, 'YYYY-MM-DD') AS effective_date, to_char(r.revision_due_date, 'YYYY-MM-DD') AS revision_due_date,
            r.lock_version, r.workflow_instance_id, t.review_interval_months, t.review_offset_days, r.source_file_id, r.source_sha256, t.form_numbering, r.form_schema
     FROM doc.revision r
     JOIN doc.document d ON d.id = r.document_id
     JOIN doc.document_type t ON t.tenant_id = d.tenant_id AND t.code = d.type_code
     LEFT JOIN doc.template tpl ON tpl.tenant_id = r.tenant_id AND tpl.key = r.template_key AND tpl.version = r.template_version
     WHERE r.id = $1 ${forUpdate ? "FOR UPDATE OF r" : ""}`,
    [revisionId],
  );
  const r = rows[0];
  if (r === undefined) throw new Error(`unknown revision ${revisionId}`);
  const sections = await client.query<{ section_key: string; content: unknown; not_applicable: boolean }>(
    `SELECT section_key, content, not_applicable FROM doc.section_content WHERE revision_id = $1 ORDER BY section_key`,
    [revisionId],
  );
  const links = await client.query<{ link_type: RevisionLink["type"]; target_document_id: string; doc_number: string }>(
    `SELECT l.link_type, l.target_document_id, d.doc_number FROM doc.link l JOIN doc.document d ON d.id = l.target_document_id
     WHERE l.revision_id = $1 ORDER BY l.link_type, d.doc_number`,
    [revisionId],
  );
  return {
    revisionId: r.id,
    documentId: r.document_id,
    docNumber: r.doc_number,
    title: r.title,
    typeCode: r.type_code,
    department: r.department,
    authoringMode: r.authoring_mode,
    revisionNo: r.revision_no,
    status: r.status,
    changeType: r.change_type,
    reason: r.reason,
    changedSections: r.changed_sections,
    trainingRequired: r.training_required,
    templateKey: r.template_key,
    templateVersion: r.template_version,
    templateSections: r.template_sections ?? [],
    effectiveDate: r.effective_date,
    revisionDueDate: r.revision_due_date,
    lockVersion: r.lock_version,
    workflowInstanceId: r.workflow_instance_id,
    reviewIntervalMonths: r.review_interval_months,
    reviewOffsetDays: r.review_offset_days,
    sections: Object.fromEntries(sections.rows.map((s) => [s.section_key, { content: s.content, notApplicable: s.not_applicable }])),
    links: links.rows.map((l) => ({ type: l.link_type, targetDocumentId: l.target_document_id, targetDocNumber: l.doc_number })),
    sourceFileId: r.source_file_id,
    sourceSha256: r.source_sha256,
    formSchema: r.form_schema,
    displayNumber: r.form_numbering ? `${r.doc_number}-${String(r.revision_no).padStart(2, "0")}` : r.doc_number,
  };
}

/** The content that signatures on a revision are bound to (DOC-REQ-021). */
export async function revisionSignedContent(client: pg.ClientBase, revisionId: string): Promise<Record<string, unknown>> {
  const r = await getRevision(client, revisionId);
  return {
    docNumber: r.docNumber,
    revisionNo: r.revisionNo,
    title: r.title,
    typeCode: r.typeCode,
    sections: r.sections,
    links: r.links.map((l) => ({ type: l.type, targetDocNumber: l.targetDocNumber })),
    // File-based documents: signatures bind to the exact file (DOC-REQ-013).
    ...(r.authoringMode === "file" ? { fileSha256: r.sourceSha256 } : {}),
    // Forms: approving a revision approves its field schema (DOC-REQ-071).
    ...(r.formSchema === null ? {} : { formSchema: r.formSchema }),
  };
}

async function insertRevision(
  client: pg.ClientBase,
  values: {
    documentId: string;
    revisionNo: number;
    changeType: RevisionView["changeType"];
    reason: string | null;
    changedSections: string[];
    templateKey: string | null;
    templateVersion: number | null;
    trainingRequired: boolean;
    userId: string;
  },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO doc.revision (tenant_id, document_id, revision_no, status, change_type, reason, changed_sections,
                               template_key, template_version, training_required, created_by)
     VALUES (kernel.current_tenant_id(), $1, $2, 'draft', $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      values.documentId,
      values.revisionNo,
      values.changeType,
      values.reason,
      values.changedSections,
      values.templateKey,
      values.templateVersion,
      values.trainingRequired,
      values.userId,
    ],
  );
  const revisionId = (rows as [{ id: string }])[0].id;
  const instance = await startWorkflow(client, { workflowKey: "doc.revision", recordType: "doc.revision", recordId: revisionId });
  await client.query(`UPDATE doc.revision SET workflow_instance_id = $2 WHERE id = $1`, [revisionId, instance.id]);
  return revisionId;
}

/**
 * Creates a document with a number from its type's scheme and revision 00 as a draft (DOC-REQ-002, 005).
 * Needs doc.document.create; the creator becomes the owner.
 */
export async function createDocument(
  client: pg.ClientBase,
  input: { typeCode: string; title: string; department?: string; parentDocumentId?: string },
): Promise<{ documentId: string; docNumber: string; revisionId: string }> {
  const types = await client.query<{ numbering_scheme: string; uses_department: boolean; template_key: string | null; form_numbering: boolean }>(
    `SELECT numbering_scheme, uses_department, template_key, form_numbering FROM doc.document_type WHERE code = $1`,
    [input.typeCode],
  );
  const type = types.rows[0];
  // DOC-REQ-003: a form belongs to its parent document and takes its number and department from it.
  const parent = type?.form_numbering ? await formParent(client, input.parentDocumentId) : null;
  if (!type?.form_numbering && input.parentDocumentId !== undefined) throw new Error("only forms belong to a parent document");
  const department = parent === null ? input.department : (parent.department ?? undefined);
  const userId = await requireDocPermission(client, "doc.document.create", { typeCode: input.typeCode, department: department ?? null });
  if (type === undefined) throw new Error(`unknown document type "${input.typeCode}"`);
  if (parent === null && type.uses_department && department === undefined) {
    throw new Error(`a department is required for document type ${input.typeCode}`);
  }
  let docNumber =
    parent === null
      ? await nextNumber(client, type.numbering_scheme, type.uses_department ? { DEPT: department as string } : {})
      : `${parent.doc_number}-F${String(parent.forms + 1).padStart(2, "0")}`;
  // Imported legacy documents keep their own numbers (DOC-REQ-096): skip numbers already in use.
  while (parent === null && ((await client.query(`SELECT 1 FROM doc.document WHERE doc_number = $1`, [docNumber])).rowCount as number) > 0) {
    docNumber = await nextNumber(client, type.numbering_scheme, type.uses_department ? { DEPT: department as string } : {});
  }
  const doc = await client.query<{ id: string }>(
    `INSERT INTO doc.document (tenant_id, doc_number, type_code, title, department, owner_user_id, parent_document_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6) RETURNING id`,
    [docNumber, input.typeCode, input.title, department ?? null, userId, parent?.id ?? null],
  );
  const documentId = (doc.rows as [{ id: string }])[0].id;
  const template = await client.query<{ version: number | null }>(`SELECT max(version) AS version FROM doc.template WHERE key = $1`, [
    type.template_key,
  ]);
  const revisionId = await insertRevision(client, {
    documentId,
    revisionNo: 0,
    changeType: "new",
    reason: null,
    changedSections: [],
    templateKey: type.template_key,
    templateVersion: (template.rows as [{ version: number | null }])[0].version,
    trainingRequired: true,
    userId,
  });
  await appendAuditEvent(client, {
    action: "doc.document.created",
    recordType: "doc.document",
    recordId: documentId,
    after: { docNumber, typeCode: input.typeCode, title: input.title, department: input.department ?? null },
  });
  return { documentId, docNumber, revisionId };
}

/** The parent of a new form, locked so two forms never get the same number (DOC-REQ-003). */
async function formParent(
  client: pg.ClientBase,
  parentDocumentId: string | undefined,
): Promise<{ id: string; doc_number: string; department: string | null; forms: number }> {
  if (parentDocumentId === undefined) throw new Error("a form belongs to a parent document; choose it");
  const { rows } = await client.query<{ id: string; doc_number: string; department: string | null; is_form: boolean }>(
    `SELECT d.id, d.doc_number, d.department, t.form_numbering AS is_form
       FROM doc.document d JOIN doc.document_type t ON t.tenant_id = d.tenant_id AND t.code = d.type_code
      WHERE d.id = $1 FOR UPDATE OF d`,
    [parentDocumentId],
  );
  const p = rows[0];
  if (p === undefined) throw new Error("unknown parent document");
  if (p.is_form) throw new Error("a form cannot own forms");
  const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM doc.document WHERE parent_document_id = $1`, [p.id]);
  return { id: p.id, doc_number: p.doc_number, department: p.department, forms: (count.rows as [{ n: number }])[0].n };
}

/** Forms of a document, by number (DOC-REQ-003). */
export async function listForms(client: pg.ClientBase, documentId: string): Promise<{ documentId: string; docNumber: string; title: string }[]> {
  const { rows } = await client.query<{ documentId: string; docNumber: string; title: string }>(
    `SELECT id AS "documentId", doc_number AS "docNumber", title FROM doc.document WHERE parent_document_id = $1 ORDER BY doc_number`,
    [documentId],
  );
  return rows;
}

/**
 * Starts the next revision of a document from its effective revision (DOC-REQ-024, 030). Needs a reason;
 * the sections and links of the effective revision are copied into the new draft.
 */
export async function startRevision(
  client: pg.ClientBase,
  input: { documentId: string; changeType: "substantive" | "periodic_no_change"; reason: string; changedSections?: string[] },
): Promise<{ revisionId: string; revisionNo: number }> {
  const doc = await client.query<{ type_code: string; department: string | null }>(`SELECT type_code, department FROM doc.document WHERE id = $1`, [input.documentId]);
  const d = doc.rows[0];
  const userId = d === undefined ? await requirePermission(client, "doc.revision.author") : await requireDocPermission(client, "doc.revision.author", { typeCode: d.type_code, department: d.department });
  return openRevision(client, userId, input);
}

/** Core of startRevision without the author permission check; also used by a completed periodic review. */
export async function openRevision(
  client: pg.ClientBase,
  userId: string,
  input: { documentId: string; changeType: "substantive" | "periodic_no_change"; reason: string; changedSections?: string[] },
): Promise<{ revisionId: string; revisionNo: number }> {
  if (input.reason.trim() === "") throw new Error("A reason for the new revision is required");
  const docs = await client.query(`SELECT 1 FROM doc.document WHERE id = $1 FOR UPDATE`, [input.documentId]);
  if (docs.rowCount === 0) throw new Error(`unknown document ${input.documentId}`);
  const open = await client.query(
    `SELECT 1 FROM doc.revision WHERE document_id = $1 AND status IN ('draft', 'in_review', 'pending_approval', 'approved')`,
    [input.documentId],
  );
  if (open.rowCount !== 0) throw new Error(`document ${input.documentId} already has an open revision`);
  const effective = await client.query<{ id: string; revision_no: number; template_key: string | null; template_version: number | null }>(
    `SELECT id, revision_no, template_key, template_version FROM doc.revision WHERE document_id = $1 AND status = 'effective'`,
    [input.documentId],
  );
  const current = effective.rows[0];
  if (current === undefined) throw new Error(`document ${input.documentId} has no effective revision to revise`);
  const settings = await client.query<{ periodic_no_change_requires_training: boolean }>(
    `SELECT periodic_no_change_requires_training FROM doc.settings`,
  );
  const trainingRequired =
    input.changeType === "substantive" || (settings.rows as [{ periodic_no_change_requires_training: boolean }])[0].periodic_no_change_requires_training;

  const revisionNo = current.revision_no + 1;
  const revisionId = await insertRevision(client, {
    documentId: input.documentId,
    revisionNo,
    changeType: input.changeType,
    reason: input.reason,
    changedSections: input.changedSections ?? [],
    templateKey: current.template_key,
    templateVersion: current.template_version,
    trainingRequired,
    userId,
  });
  await client.query(
    `INSERT INTO doc.section_content (tenant_id, revision_id, section_key, content, not_applicable)
     SELECT tenant_id, $2, section_key, content, not_applicable FROM doc.section_content WHERE revision_id = $1`,
    [current.id, revisionId],
  );
  await client.query(
    `UPDATE doc.revision n SET source_file_id = o.source_file_id, source_sha256 = o.source_sha256, form_schema = o.form_schema FROM doc.revision o WHERE o.id = $1 AND n.id = $2`,
    [current.id, revisionId],
  );
  await client.query(
    `INSERT INTO doc.link (tenant_id, revision_id, link_type, target_document_id)
     SELECT tenant_id, $2, link_type, target_document_id FROM doc.link WHERE revision_id = $1`,
    [current.id, revisionId],
  );
  await appendAuditEvent(client, {
    action: "doc.revision.started",
    recordType: "doc.revision",
    recordId: revisionId,
    recordVersion: revisionNo,
    after: { documentId: input.documentId, changeType: input.changeType, changedSections: input.changedSections ?? [] },
    reason: input.reason,
  });
  return { revisionId, revisionNo };
}

/** Revision history generated from the revision records (DOC-REQ-024); never typed by hand. */
export async function revisionHistory(
  client: pg.ClientBase,
  documentId: string,
): Promise<{ revisionNo: number; effectiveDate: string; reason: string; status: string }[]> {
  const { rows } = await client.query<{ revision_no: number; effective_date: string; reason: string; status: string }>(
    `SELECT revision_no, to_char(effective_date, 'YYYY-MM-DD') AS effective_date,
            CASE WHEN change_type = 'new' THEN 'New issuance' ELSE reason END AS reason, status
     FROM doc.revision WHERE document_id = $1 AND status IN ('effective', 'superseded', 'obsolete')
     ORDER BY revision_no`,
    [documentId],
  );
  return rows.map((r) => ({ revisionNo: r.revision_no, effectiveDate: r.effective_date, reason: r.reason, status: r.status }));
}
