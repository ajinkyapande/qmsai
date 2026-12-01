import { appendAuditEvent, publishWorkflowDefinition, setPluginEnabled } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { CUS_COMPLAINT_WORKFLOW, CUS_NOTICE_WORKFLOW, CUS_REPORT_WORKFLOW } from "./workflows";

const key = z.string().regex(/^[a-z][a-z0-9_]*$/, "keys are lower-case words");

/** Enables CUS with the numbering schemes for complaints and reports (CUS-REQ-001). Needs cus.admin. Audited. */
export async function installCus(client: pg.ClientBase, input: { complaintScheme: string; reportScheme: string }): Promise<void> {
  await requirePermission(client, "cus.admin");
  for (const scheme of [input.complaintScheme, input.reportScheme]) {
    if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [scheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${scheme}"`);
  }
  await publishWorkflowDefinition(client, CUS_COMPLAINT_WORKFLOW);
  await publishWorkflowDefinition(client, CUS_REPORT_WORKFLOW);
  await setPluginEnabled(client, { plugin: "cus", enabled: true });
  await client.query(
    `INSERT INTO cus.settings (tenant_id, complaint_scheme, report_scheme) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT (tenant_id) DO UPDATE SET complaint_scheme = EXCLUDED.complaint_scheme, report_scheme = EXCLUDED.report_scheme`,
    [input.complaintScheme, input.reportScheme],
  );
  await appendAuditEvent(client, { action: "cus.configured", recordType: "cus.settings", recordId: "cus", after: input });
}

/** A reportability screening question; a "yes" suggests the complaint may be reportable (CUS-REQ-001). Upsert, audited. */
export async function defineScreeningQuestion(client: pg.ClientBase, input: { key: string; text: string; position: number; active?: boolean }): Promise<void> {
  await requirePermission(client, "cus.admin");
  const k = key.parse(input.key);
  if (input.text.trim() === "") throw new Error("write the question");
  const active = input.active ?? true;
  await client.query(
    `INSERT INTO cus.screening_question (tenant_id, key, text, position, active) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)
     ON CONFLICT (tenant_id, key) DO UPDATE SET text = EXCLUDED.text, position = EXCLUDED.position, active = EXCLUDED.active`,
    [k, input.text.trim(), input.position, active],
  );
  await appendAuditEvent(client, { action: "cus.screening_question.defined", recordType: "cus.screening_question", recordId: k, after: { text: input.text.trim(), position: input.position, active } });
}

const ReportType = z.object({ key, jurisdiction: z.string().trim().min(1), name: z.string().trim().min(1), deadlineDays: z.number().int().min(0) });

/** A report type of a jurisdiction and its deadline in days from awareness (CUS-REQ-001; Q-017). Upsert, audited. */
export async function defineReportType(client: pg.ClientBase, input: z.input<typeof ReportType>): Promise<void> {
  await requirePermission(client, "cus.admin");
  const t = ReportType.parse(input);
  await client.query(
    `INSERT INTO cus.report_type (tenant_id, key, jurisdiction, name, deadline_days) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)
     ON CONFLICT (tenant_id, key) DO UPDATE SET jurisdiction = EXCLUDED.jurisdiction, name = EXCLUDED.name, deadline_days = EXCLUDED.deadline_days`,
    [t.key, t.jurisdiction, t.name, t.deadlineDays],
  );
  await appendAuditEvent(client, { action: "cus.report_type.defined", recordType: "cus.report_type", recordId: t.key, after: t });
}

/** Enables advisory notices / recall with their numbering and workflow (CUS-REQ-010). Needs cus.admin; CUS installed. */
export async function configureNotices(client: pg.ClientBase, input: { noticeScheme: string }): Promise<void> {
  await requirePermission(client, "cus.admin");
  await cusSettings(client);
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.noticeScheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.noticeScheme}"`);
  await publishWorkflowDefinition(client, CUS_NOTICE_WORKFLOW);
  await client.query(`UPDATE cus.settings SET notice_scheme = $1`, [input.noticeScheme]);
  await appendAuditEvent(client, { action: "cus.notices_configured", recordType: "cus.settings", recordId: "cus", after: input });
}

/** Internal: the tenant's CUS settings, or an error when CUS is not installed. */
export async function cusSettings(client: pg.ClientBase): Promise<{ complaintScheme: string; reportScheme: string }> {
  const s = (await client.query<{ complaintScheme: string; reportScheme: string }>(`SELECT complaint_scheme AS "complaintScheme", report_scheme AS "reportScheme" FROM cus.settings`)).rows[0];
  if (s === undefined) throw new Error("complaint handling is not installed for this tenant");
  return s;
}
