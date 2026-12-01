import { appendAuditEvent, createNotifications, nextNumber, publishEvent, scheduleDueItem, signRecord, startWorkflow, transition, type CredentialVerifier, type Credentials, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { holdersOf } from "./people";
import { requirePermission } from "./permissions";
import { cusSettings } from "./setup";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const Log = z.object({
  channel: z.enum(["email", "phone", "portal", "distributor", "visit", "other"]),
  customer: z.string().trim().min(1),
  product: z.string().trim().min(1),
  lotRef: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1),
  occurredOn: date.optional(),
  awareOn: date,
});
export type ComplaintFields = z.input<typeof Log>;

/** Logs a numbered complaint and notifies QA and regulatory affairs (CUS-REQ-002). Needs cus.complaint.log. Audited. */
export async function logComplaint(client: pg.ClientBase, input: ComplaintFields): Promise<{ complaintId: string; number: string }> {
  const userId = await requirePermission(client, "cus.complaint.log");
  const f = Log.parse(input);
  const settings = await cusSettings(client);
  const number = await nextNumber(client, settings.complaintScheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "cus.complaint", recordType: "cus.complaint", recordId: id });
  await client.query(
    `INSERT INTO cus.complaint (tenant_id, id, number, channel, customer, product, lot_ref, description, occurred_on, aware_on, logged_by, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, number, f.channel, f.customer, f.product, f.lotRef ?? null, f.description, f.occurredOn ?? null, f.awareOn, userId, wf.id],
  );
  await appendAuditEvent(client, { action: "cus.complaint.logged", recordType: "cus.complaint", recordId: id, after: { number, ...f } });
  const userIds = [...new Set([...(await holdersOf(client, "cus.complaint.investigate")), ...(await holdersOf(client, "cus.reportability.decide"))])];
  await createNotifications(client, { userIds, kind: "cus.complaint_logged", title: `Complaint logged: ${number} (${f.product})`, link: `/complaints/${id}`, dedupeKey: `cus:complaint:${id}:logged` });
  return { complaintId: id, number };
}

export type ComplaintStatus = "open" | "investigated" | "closed" | "cancelled";

export interface ComplaintView {
  complaintId: string;
  number: string;
  channel: string;
  customer: string;
  product: string;
  lotRef: string | null;
  description: string;
  occurredOn: string | null;
  awareOn: string;
  loggedByName: string;
  status: ComplaintStatus;
  workflowInstanceId: string;
  investigated: boolean | null;
  investigationNote: string | null;
  rcaMethod: string | null;
  rootCause: string | null;
  externalParty: string | null;
  capaRef: string | null;
  screening: Record<string, boolean> | null;
  reportable: boolean | null;
  reportabilityRationale: string | null;
  responseOn: string | null;
  responseSummary: string | null;
  closedAt: Date | null;
  reports: { reportId: string; number: string; typeName: string; jurisdiction: string; dueOn: string; status: string }[];
}

/** One complaint with investigation, reportability, response and reports. Throws for an unknown id (also another tenant's). */
export async function getComplaint(client: pg.ClientBase, complaintId: string): Promise<ComplaintView> {
  const { rows } = await client.query<Omit<ComplaintView, "reports">>(
    `SELECT c.id AS "complaintId", c.number, c.channel, c.customer, c.product, c.lot_ref AS "lotRef", c.description, to_char(c.occurred_on, 'YYYY-MM-DD') AS "occurredOn",
            to_char(c.aware_on, 'YYYY-MM-DD') AS "awareOn", u.display_name AS "loggedByName", c.status, c.workflow_instance_id AS "workflowInstanceId",
            c.investigated, c.investigation_note AS "investigationNote", c.rca_method AS "rcaMethod", c.root_cause AS "rootCause", c.external_party AS "externalParty",
            c.capa_ref AS "capaRef", c.screening, c.reportable, c.reportability_rationale AS "reportabilityRationale",
            to_char(c.response_on, 'YYYY-MM-DD') AS "responseOn", c.response_summary AS "responseSummary", c.closed_at AS "closedAt"
       FROM cus.complaint c JOIN kernel.app_user u ON u.id = c.logged_by WHERE c.id = $1`,
    [complaintId],
  );
  const c = rows[0];
  if (c === undefined) throw new Error(`unknown complaint ${complaintId}`);
  const reports = await client.query<ComplaintView["reports"][number]>(
    `SELECT r.id AS "reportId", r.number, t.name AS "typeName", t.jurisdiction, to_char(r.due_on, 'YYYY-MM-DD') AS "dueOn", r.status
       FROM cus.report r JOIN cus.report_type t ON t.tenant_id = r.tenant_id AND t.key = r.report_type_key WHERE r.complaint_id = $1 ORDER BY r.number`,
    [complaintId],
  );
  return { ...c, reports: reports.rows };
}

export type ComplaintActionInput =
  | { action: "investigate"; investigated: boolean; note?: string; rcaMethod?: "5_why" | "fishbone" | "5m1e" | "other"; rootCause?: string; externalParty?: string; capaRef?: string }
  | { action: "close" }
  | { action: "cancel"; reason: string };
export type ComplaintActionResult = { ok: true; status: ComplaintStatus } | { ok: false; code: RefusalCode | "invalid"; message: string };

const blank = (v: string | undefined) => (v ?? "").trim() === "";
const trimOrNull = (v: string | undefined) => (blank(v) ? null : (v as string).trim());

/**
 * Moves a complaint through its workflow (CUS-REQ-003, 006): investigate (signed; justification when not investigated,
 * otherwise root cause), close (signed, gated), cancel (logged in error, reason). Close publishes cus.complaint.closed.
 */
export async function actOnComplaint(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { complaintId: string; signature?: { credentials: { password: string } } } & ComplaintActionInput,
): Promise<ComplaintActionResult> {
  const c = await getComplaint(client, input.complaintId);
  if (input.action === "investigate") {
    if (!input.investigated && blank(input.note)) return { ok: false, code: "invalid", message: "justify why the complaint is not investigated" };
    if (input.investigated && (input.rcaMethod === undefined || blank(input.rootCause))) return { ok: false, code: "invalid", message: "record the root-cause method and cause" };
  }
  const content: Record<string, unknown> = { number: c.number, customer: c.customer, product: c.product, lotRef: c.lotRef, description: c.description, ...input };
  delete content.signature;
  delete content.complaintId;
  const result = await transition(client, deps, {
    instanceId: c.workflowInstanceId,
    action: input.action,
    ...(input.action === "cancel" ? { reason: input.reason } : {}),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content,
    recordVersion: 1,
    gateContext: { complaintId: c.complaintId },
  });
  if (!result.ok) {
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((r): r is string => Boolean(r));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as ComplaintStatus;
  if (input.action === "investigate") {
    await client.query(
      `UPDATE cus.complaint SET status = $2, investigated = $3, investigation_note = $4, rca_method = $5, root_cause = $6, external_party = $7, capa_ref = $8 WHERE id = $1`,
      [c.complaintId, status, input.investigated, trimOrNull(input.note), input.rcaMethod ?? null, trimOrNull(input.rootCause), trimOrNull(input.externalParty), trimOrNull(input.capaRef)],
    );
  } else {
    await client.query(`UPDATE cus.complaint SET status = $2, closed_at = CASE WHEN $2 = 'closed' THEN now() END WHERE id = $1`, [c.complaintId, status]);
    if (status === "closed") await publishEvent(client, { type: "cus.complaint.closed", version: 1, payload: { complaintId: c.complaintId, number: c.number, product: c.product, reportable: c.reportable } });
  }
  return { ok: true, status };
}

export type SignedResult<T> = ({ ok: true } & T) | { ok: false; code: "signature_rejected"; message: string };

/**
 * Regulatory affairs answers every active screening question and records the signed reportability decision with a
 * rationale (CUS-REQ-004). A reportable complaint gets a draft report per chosen report type, due `deadline_days` after
 * the awareness date, with reminders to the report submitters.
 */
export async function decideReportability(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { complaintId: string; answers: Record<string, boolean>; reportable: boolean; rationale: string; reportTypes?: string[]; credentials: Credentials },
): Promise<SignedResult<{ reports: string[] }>> {
  const userId = await requirePermission(client, "cus.reportability.decide");
  const c = await getComplaint(client, input.complaintId);
  if (c.status === "closed" || c.status === "cancelled") throw new Error(`the complaint is ${c.status}`);
  if (c.reportable !== null) throw new Error("the reportability decision is already recorded");
  const questions = (await client.query<{ key: string }>(`SELECT key FROM cus.screening_question WHERE active ORDER BY position`)).rows.map((q) => q.key);
  const missing = questions.find((k) => typeof input.answers[k] !== "boolean");
  if (missing !== undefined) throw new Error(`answer the screening question ${missing}`);
  if (input.rationale.trim() === "") throw new Error("give the rationale for the decision");
  const types = [...new Set(input.reportTypes ?? [])];
  if (input.reportable && types.length === 0) throw new Error("choose at least one report type for a reportable complaint");
  if (!input.reportable && types.length > 0) throw new Error("a non-reportable complaint has no reports");
  const known = (await client.query<{ key: string; deadline_days: number }>(`SELECT key, deadline_days FROM cus.report_type WHERE key = ANY($1)`, [types])).rows;
  const unknown = types.find((t) => !known.some((k) => k.key === t));
  if (unknown !== undefined) throw new Error(`unknown report type ${unknown}`);
  const answers = Object.fromEntries(questions.map((k) => [k, input.answers[k] as boolean]));
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Reportability decided",
    recordType: "cus.complaint",
    recordId: c.complaintId,
    recordVersion: 1,
    content: { number: c.number, answers, reportable: input.reportable, rationale: input.rationale.trim(), reportTypes: types },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `UPDATE cus.complaint SET screening = $2, reportable = $3, reportability_rationale = $4, reportability_by = $5, reportability_signature = $6 WHERE id = $1`,
    [c.complaintId, JSON.stringify(answers), input.reportable, input.rationale.trim(), userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "cus.reportability.decided", recordType: "cus.complaint", recordId: c.complaintId, after: { answers, reportable: input.reportable, rationale: input.rationale.trim(), reportTypes: types } });
  const settings = await cusSettings(client);
  const numbers: string[] = [];
  for (const t of known) {
    const number = await nextNumber(client, settings.reportScheme);
    const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
    const wf = await startWorkflow(client, { workflowKey: "cus.report", recordType: "cus.report", recordId: id });
    const due = (await client.query<{ d: string }>(`SELECT to_char($1::date + $2::int, 'YYYY-MM-DD') AS d`, [c.awareOn, t.deadline_days])).rows[0]?.d as string;
    await client.query(
      `INSERT INTO cus.report (tenant_id, id, number, complaint_id, report_type_key, due_on, workflow_instance_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`,
      [id, number, c.complaintId, t.key, due, wf.id],
    );
    await scheduleDueItem(client, {
      kind: "cus.report_due",
      recordType: "cus.report",
      recordId: id,
      title: `Regulatory report due: ${number} (${c.number})`,
      link: `/complaints/reports/${id}`,
      dueAt: new Date(`${due}T00:00:00Z`),
      reminderDays: [0],
      assigneePermission: "cus.report.submit",
    });
    await appendAuditEvent(client, { action: "cus.report.created", recordType: "cus.report", recordId: id, after: { number, complaint: c.number, type: t.key, dueOn: due } });
    numbers.push(number);
  }
  return { ok: true, reports: numbers };
}

/** QA records the response sent to the customer (CUS-REQ-006). Audited. */
export async function recordCustomerResponse(client: pg.ClientBase, input: { complaintId: string; respondedOn: string; summary: string }): Promise<void> {
  await requirePermission(client, "cus.complaint.investigate");
  const c = await getComplaint(client, input.complaintId);
  if (c.status === "closed" || c.status === "cancelled") throw new Error(`the complaint is ${c.status}`);
  date.parse(input.respondedOn);
  if (input.summary.trim() === "") throw new Error("summarise the response");
  await client.query(`UPDATE cus.complaint SET response_on = $2, response_summary = $3 WHERE id = $1`, [c.complaintId, input.respondedOn, input.summary.trim()]);
  await appendAuditEvent(client, { action: "cus.complaint.responded", recordType: "cus.complaint", recordId: c.complaintId, after: { respondedOn: input.respondedOn, summary: input.summary.trim() } });
}

export interface ComplaintListItem {
  complaintId: string;
  number: string;
  customer: string;
  product: string;
  lotRef: string | null;
  awareOn: string;
  status: ComplaintStatus;
  reportable: boolean | null;
}

/** The complaint register, newest first (CUS-REQ-007). */
export async function listComplaints(client: pg.ClientBase): Promise<ComplaintListItem[]> {
  const { rows } = await client.query<ComplaintListItem>(
    `SELECT id AS "complaintId", number, customer, product, lot_ref AS "lotRef", to_char(aware_on, 'YYYY-MM-DD') AS "awareOn", status, reportable
       FROM cus.complaint ORDER BY created_at DESC, number DESC`,
  );
  return rows;
}
