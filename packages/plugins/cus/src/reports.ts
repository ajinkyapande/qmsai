import { appendAuditEvent, completeDueItem, publishEvent, transition, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

export type ReportStatus = "draft" | "submitted" | "acknowledged" | "closed";

export interface ReportView {
  reportId: string;
  number: string;
  complaintId: string;
  complaintNumber: string;
  typeKey: string;
  typeName: string;
  jurisdiction: string;
  dueOn: string;
  overdue: boolean;
  status: ReportStatus;
  workflowInstanceId: string;
  submittedOn: string | null;
  authorityRef: string | null;
  proof: string | null;
  acknowledgedOn: string | null;
  fsca: string | null;
}

const SELECT = `SELECT r.id AS "reportId", r.number, r.complaint_id AS "complaintId", c.number AS "complaintNumber", r.report_type_key AS "typeKey", t.name AS "typeName",
            t.jurisdiction, to_char(r.due_on, 'YYYY-MM-DD') AS "dueOn", (r.status = 'draft' AND r.due_on < current_date) AS overdue, r.status,
            r.workflow_instance_id AS "workflowInstanceId", to_char(r.submitted_on, 'YYYY-MM-DD') AS "submittedOn", r.authority_ref AS "authorityRef", r.proof,
            to_char(r.acknowledged_on, 'YYYY-MM-DD') AS "acknowledgedOn", r.fsca
       FROM cus.report r JOIN cus.complaint c ON c.id = r.complaint_id JOIN cus.report_type t ON t.tenant_id = r.tenant_id AND t.key = r.report_type_key`;

/** One regulatory report. Throws for an unknown id (also another tenant's). */
export async function getReport(client: pg.ClientBase, reportId: string): Promise<ReportView> {
  const r = (await client.query<ReportView>(`${SELECT} WHERE r.id = $1`, [reportId])).rows[0];
  if (r === undefined) throw new Error(`unknown report ${reportId}`);
  return r;
}

/** All regulatory reports, most urgent first (CUS-REQ-005, 007). */
export async function listReports(client: pg.ClientBase): Promise<ReportView[]> {
  return (await client.query<ReportView>(`${SELECT} ORDER BY (r.status = 'draft') DESC, r.due_on, r.number`)).rows;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

export type ReportActionInput =
  | { action: "submit"; submittedOn: string; authorityRef: string; proof: string }
  | { action: "acknowledge"; acknowledgedOn: string }
  | { action: "close" };
export type ReportActionResult = { ok: true; status: ReportStatus } | { ok: false; code: RefusalCode | "invalid"; message: string };

/**
 * Moves a regulatory report through its workflow (CUS-REQ-005): submit (signed; date, authority reference, proof of
 * submission), acknowledge (date), close (signed). Submitting closes the reminder and publishes cus.report.submitted.
 */
export async function actOnReport(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { reportId: string; signature?: { credentials: { password: string } } } & ReportActionInput,
): Promise<ReportActionResult> {
  const r = await getReport(client, input.reportId);
  if (input.action === "submit") {
    if (!date.safeParse(input.submittedOn).success || input.authorityRef.trim() === "" || input.proof.trim() === "") {
      return { ok: false, code: "invalid", message: "give the submission date, the authority's reference and the proof of submission" };
    }
  }
  if (input.action === "acknowledge" && !date.safeParse(input.acknowledgedOn).success) return { ok: false, code: "invalid", message: "give the acknowledgement date" };
  const content: Record<string, unknown> = { number: r.number, complaint: r.complaintNumber, type: r.typeKey, jurisdiction: r.jurisdiction, dueOn: r.dueOn, ...input };
  delete content.signature;
  delete content.reportId;
  const result = await transition(client, deps, {
    instanceId: r.workflowInstanceId,
    action: input.action,
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content,
    recordVersion: 1,
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  const status = result.instance.state as ReportStatus;
  if (input.action === "submit") {
    await client.query(`UPDATE cus.report SET status = $2, submitted_on = $3, authority_ref = $4, proof = $5 WHERE id = $1`, [r.reportId, status, input.submittedOn, input.authorityRef.trim(), input.proof.trim()]);
    await completeDueItem(client, { kind: "cus.report_due", recordType: "cus.report", recordId: r.reportId });
    await publishEvent(client, { type: "cus.report.submitted", version: 1, payload: { reportId: r.reportId, number: r.number, complaintId: r.complaintId, jurisdiction: r.jurisdiction, late: input.submittedOn > r.dueOn } });
  } else if (input.action === "acknowledge") {
    await client.query(`UPDATE cus.report SET status = $2, acknowledged_on = $3 WHERE id = $1`, [r.reportId, status, input.acknowledgedOn]);
  } else {
    await client.query(`UPDATE cus.report SET status = $2 WHERE id = $1`, [r.reportId, status]);
  }
  return { ok: true, status };
}

/** Records the field safety corrective action taken with a report, if any (CUS-REQ-005; brief M-21). Audited. */
export async function recordFsca(client: pg.ClientBase, input: { reportId: string; fsca: string }): Promise<void> {
  await requirePermission(client, "cus.report.submit");
  const r = await getReport(client, input.reportId);
  if (r.status === "closed") throw new Error("the report is closed");
  if (input.fsca.trim() === "") throw new Error("describe the field safety corrective action");
  await client.query(`UPDATE cus.report SET fsca = $2 WHERE id = $1`, [r.reportId, input.fsca.trim()]);
  await appendAuditEvent(client, { action: "cus.report.fsca", recordType: "cus.report", recordId: r.reportId, before: { fsca: r.fsca }, after: { fsca: input.fsca.trim() } });
}
