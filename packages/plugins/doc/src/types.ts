import { appendAuditEvent } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Section = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/, "invalid section key"),
  number: z.string().min(1),
  heading: z.string().min(1),
  contentType: z.enum(["text", "list", "procedure"]),
  required: z.boolean(),
  allowNa: z.boolean(),
});
export type TemplateSection = z.infer<typeof Section>;

const Template = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/, "invalid template key"),
  sections: z.array(Section).min(1, "a template needs at least one section"),
});

/** Publishes the next version of a document template (DOC-REQ-010). Needs doc.admin. Returns the version. */
export async function defineDocTemplate(client: pg.ClientBase, input: { key: string; sections: TemplateSection[] }): Promise<number> {
  await requirePermission(client, "doc.admin");
  const t = Template.parse(input);
  const keys = new Set<string>();
  for (const s of t.sections) {
    if (keys.has(s.key)) throw new Error(`duplicate section "${s.key}"`);
    keys.add(s.key);
  }
  const { rows } = await client.query<{ version: number }>(
    `INSERT INTO doc.template (tenant_id, key, version, sections)
     SELECT kernel.current_tenant_id(), $1, coalesce(max(version), 0) + 1, $2 FROM doc.template WHERE key = $1
     RETURNING version`,
    [t.key, JSON.stringify(t.sections)],
  );
  const version = (rows as [{ version: number }])[0].version;
  await appendAuditEvent(client, { action: "doc.template.published", recordType: "doc.template", recordId: t.key, recordVersion: version, after: t });
  return version;
}

const DocumentType = z.object({
  code: z.string().regex(/^[A-Z]{2,10}$/, "invalid document type code"),
  name: z.string().min(1),
  numberingScheme: z.string().min(1),
  /** DOC-REQ-003: documents of this type are forms numbered <parent no.>-Fnn (the scheme is then not used). */
  formNumbering: z.boolean().default(false),
  usesDepartment: z.boolean(),
  authoringMode: z.enum(["structured", "file"]),
  templateKey: z.string().optional(),
  reviewIntervalMonths: z.number().int().min(1),
  reviewOffsetDays: z.number().int().min(0).default(0),
});
export type DocumentTypeInput = z.input<typeof DocumentType>;

/** Creates or updates a document type of the current tenant (DOC-REQ-001). Needs doc.admin. */
export async function defineDocumentType(client: pg.ClientBase, input: DocumentTypeInput): Promise<void> {
  await requirePermission(client, "doc.admin");
  const t = DocumentType.parse(input);
  if (t.authoringMode === "structured" && t.templateKey === undefined) {
    throw new Error("a structured document type needs a template");
  }
  if (t.templateKey !== undefined) {
    const found = await client.query(`SELECT 1 FROM doc.template WHERE key = $1`, [t.templateKey]);
    if (found.rowCount === 0) throw new Error(`unknown template "${t.templateKey}"`);
  }
  await client.query(
    `INSERT INTO doc.document_type (tenant_id, code, name, numbering_scheme, uses_department, authoring_mode, template_key,
                                    review_interval_months, review_offset_days, form_numbering)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name, numbering_scheme = EXCLUDED.numbering_scheme,
       uses_department = EXCLUDED.uses_department, authoring_mode = EXCLUDED.authoring_mode, template_key = EXCLUDED.template_key,
       review_interval_months = EXCLUDED.review_interval_months, review_offset_days = EXCLUDED.review_offset_days,
       form_numbering = EXCLUDED.form_numbering`,
    [t.code, t.name, t.numberingScheme, t.usesDepartment, t.authoringMode, t.templateKey ?? null, t.reviewIntervalMonths, t.reviewOffsetDays, t.formNumbering],
  );
  await appendAuditEvent(client, { action: "doc.type.defined", recordType: "doc.document_type", recordId: t.code, after: t });
}
