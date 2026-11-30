import type pg from "pg";
import { appendAuditEvent } from "../audit/append";
import { hasPermission } from "../identity/users";
import { parseFormSchema, validateFormData, type FormSchema, type FormSchemaInput } from "./schema";

export interface ControlledTemplate {
  formNumber: string;
  version: number;
  schema: FormSchemaInput;
  /** False when the template is not under document control (e.g. DOC not enabled). */
  controlled: boolean;
}

/** Port implemented by DOC: returns the effective version of a controlled form template (PLUGIN_CONTRACT §5). */
export interface ControlledTemplateProvider {
  getEffectiveTemplate(client: pg.ClientBase, formNumber: string): Promise<ControlledTemplate | null>;
}

export const HEALTH_DATA_PERMISSION = "kernel.health_data.view";

export type FormRecordResult = { ok: true; formRecordId: string; version: number } | { ok: false; errors: string[] };

/** Creates a form record on the effective template version; audited (KER-REQ-192). */
export async function createFormRecord(
  client: pg.ClientBase,
  templates: ControlledTemplateProvider,
  input: { formNumber: string; recordType: string; recordId: string; data: Record<string, unknown> },
): Promise<FormRecordResult> {
  const template = await templates.getEffectiveTemplate(client, input.formNumber);
  if (template === null) throw new Error(`no effective template for form ${input.formNumber}`);
  const schema = parseFormSchema(template.schema);
  const valid = validateFormData(schema, input.data);
  if (!valid.ok) return valid;
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO kernel.form_record (tenant_id, id, version, form_number, template_version, controlled, schema, data,
                                     record_type, record_id, created_by)
     VALUES (kernel.current_tenant_id(), gen_random_uuid(), 1, $1, $2, $3, $4, $5, $6, $7,
             NULLIF(current_setting('app.user_id', true), '')::uuid)
     RETURNING id`,
    [template.formNumber, template.version, template.controlled, JSON.stringify(schema), JSON.stringify(input.data), input.recordType, input.recordId],
  );
  const formRecordId = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, {
    action: "kernel.form_record.created",
    recordType: "kernel.form_record",
    recordId: formRecordId,
    recordVersion: 1,
    after: { formNumber: template.formNumber, templateVersion: template.version, controlled: template.controlled },
  });
  return { ok: true, formRecordId, version: 1 };
}

interface FormRow {
  id: string;
  version: number;
  form_number: string;
  template_version: number;
  controlled: boolean;
  schema: FormSchema;
  data: Record<string, unknown>;
  record_type: string;
  record_id: string;
  created_by: string | null;
  created_at: Date;
}

async function loadVersion(client: pg.ClientBase, formRecordId: string, version: number | null): Promise<FormRow> {
  const { rows } = await client.query<FormRow>(
    `SELECT * FROM kernel.form_record WHERE id = $1 AND ($2::int IS NULL OR version = $2)
     ORDER BY version DESC LIMIT 1`,
    [formRecordId, version],
  );
  const row = rows[0];
  if (row === undefined) throw new Error(`unknown form record ${formRecordId}`);
  return row;
}

/**
 * Corrects a form record by adding a new version with a reason (KER-REQ-193). The data is validated
 * against the template version the record was created on; earlier versions stay unchanged.
 */
export async function correctFormRecord(
  client: pg.ClientBase,
  input: { formRecordId: string; data: Record<string, unknown>; reason: string },
): Promise<FormRecordResult> {
  if (input.reason.trim() === "") throw new Error("A reason is required for a correction");
  const latest = await loadVersion(client, input.formRecordId, null);
  const valid = validateFormData(latest.schema, input.data);
  if (!valid.ok) return valid;
  const version = latest.version + 1;
  await client.query(
    `INSERT INTO kernel.form_record (tenant_id, id, version, form_number, template_version, controlled, schema, data,
                                     record_type, record_id, reason, created_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
             NULLIF(current_setting('app.user_id', true), '')::uuid)`,
    [
      latest.id,
      version,
      latest.form_number,
      latest.template_version,
      latest.controlled,
      JSON.stringify(latest.schema),
      JSON.stringify(input.data),
      latest.record_type,
      latest.record_id,
      input.reason,
    ],
  );
  await appendAuditEvent(client, {
    action: "kernel.form_record.corrected",
    recordType: "kernel.form_record",
    recordId: latest.id,
    recordVersion: version,
    before: latest.data,
    after: input.data,
    reason: input.reason,
  });
  return { ok: true, formRecordId: latest.id, version };
}

export interface FormRecordView {
  formRecordId: string;
  version: number;
  formNumber: string;
  templateVersion: number;
  controlled: boolean;
  recordType: string;
  recordId: string;
  data: Record<string, unknown>;
  /** Health-classified fields hidden from this reader (KER-REQ-194). */
  masked: string[];
  createdBy: string | null;
  createdAt: Date;
}

/** Reads a form record version (latest by default), masking health data unless the reader may see it. */
export async function readFormRecord(
  client: pg.ClientBase,
  formRecordId: string,
  options: { version?: number } = {},
): Promise<FormRecordView> {
  const row = await loadVersion(client, formRecordId, options.version ?? null);
  const user = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const userId = (user.rows as [{ id: string | null }])[0].id;
  const mayView = userId !== null && (await hasPermission(client, userId, HEALTH_DATA_PERMISSION));
  const data = { ...row.data };
  const masked = mayView
    ? []
    : row.schema.fields.filter((f) => f.classification === "health" && data[f.key] !== undefined).map((f) => f.key);
  for (const key of masked) data[key] = "***";
  return {
    formRecordId: row.id,
    version: row.version,
    formNumber: row.form_number,
    templateVersion: row.template_version,
    controlled: row.controlled,
    recordType: row.record_type,
    recordId: row.record_id,
    data,
    masked,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}
