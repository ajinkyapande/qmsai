import { appendAuditEvent, completeDueItem, createNotifications, hasPermission, nextNumber, publishEvent, scheduleDueItem, startWorkflow, transition, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { getNc } from "./nc";
import { requirePermission } from "./permissions";
import { qevSettings } from "./setup";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const Raise = z.object({
  kind: z.enum(["corrective", "preventive"]),
  sourceType: z.enum(["nc", "complaint", "audit", "data_analysis", "other"]),
  sourceRef: z.string().trim().min(1).optional(),
  ncId: z.uuid().optional(),
  problem: z.string().trim().min(1),
  severityCode: z.string().min(1).optional(),
  department: z.string().trim().min(1).optional(),
  ownerUserId: z.uuid(),
});
export type CapaFields = z.input<typeof Raise>;

/**
 * Raises a numbered CAPA (QEV-REQ-006), optionally from an NCR (then source type "nc" and the NCR number as
 * reference). The owner is told. Needs qev.capa.raise. Audited.
 */
export async function raiseCapa(client: pg.ClientBase, input: CapaFields): Promise<{ capaId: string; number: string }> {
  const userId = await requirePermission(client, "qev.capa.raise");
  return insertCapa(client, userId, input);
}

/** Internal: creates a CAPA for `userId` without a permission check (used by raiseCapa and audit reports). */
export async function insertCapa(client: pg.ClientBase, userId: string, input: CapaFields): Promise<{ capaId: string; number: string }> {
  const f = Raise.parse(input);
  const settings = await qevSettings(client);
  let sourceRef = f.sourceRef ?? null;
  if (f.ncId !== undefined) {
    const n = await getNc(client, f.ncId);
    if (f.sourceType !== "nc") throw new Error("a CAPA raised from a nonconformance has source type nc");
    sourceRef = n.number;
  }
  if (f.severityCode !== undefined && (await client.query(`SELECT 1 FROM qev.severity WHERE code = $1`, [f.severityCode])).rowCount === 0) throw new Error(`unknown severity ${f.severityCode}`);
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [f.ownerUserId])).rowCount === 0) throw new Error("the owner must be an active user");
  const number = await nextNumber(client, settings.capaScheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "qev.capa", recordType: "qev.capa", recordId: id });
  await client.query(
    `INSERT INTO qev.capa (tenant_id, id, number, kind, source_type, source_ref, nc_id, problem, severity_code, department, owner_user_id, raised_by, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, number, f.kind, f.sourceType, sourceRef, f.ncId ?? null, f.problem, f.severityCode ?? null, f.department ?? null, f.ownerUserId, userId, wf.id],
  );
  await appendAuditEvent(client, { action: "qev.capa.raised", recordType: "qev.capa", recordId: id, after: { number, ...f, sourceRef } });
  await createNotifications(client, { userIds: [f.ownerUserId], kind: "qev.capa_assigned", title: `CAPA assigned to you: ${number}`, link: `/quality/capa/${id}`, dedupeKey: `qev:capa:${id}:owner` });
  return { capaId: id, number };
}

export type CapaStatus = "investigation" | "plan_review" | "implementation" | "effectiveness" | "closure_review" | "closed" | "cancelled";

export interface CapaView {
  capaId: string;
  number: string;
  kind: "corrective" | "preventive";
  sourceType: string;
  sourceRef: string | null;
  ncId: string | null;
  problem: string;
  severityCode: string | null;
  department: string | null;
  ownerUserId: string;
  ownerName: string;
  status: CapaStatus;
  workflowInstanceId: string;
  rcaMethod: string | null;
  rootCause: string | null;
  checkDue: string | null;
  effectivenessNote: string | null;
  closedAt: Date | null;
  createdAt: Date;
  actions: { actionId: string; description: string; ownerUserId: string; ownerName: string; dueDate: string; status: "open" | "done"; evidence: string | null }[];
}

/** One CAPA with its root cause and actions. Throws for an unknown id (also another tenant's). */
export async function getCapa(client: pg.ClientBase, capaId: string): Promise<CapaView> {
  const { rows } = await client.query<Omit<CapaView, "actions">>(
    `SELECT c.id AS "capaId", c.number, c.kind, c.source_type AS "sourceType", c.source_ref AS "sourceRef", c.nc_id AS "ncId", c.problem, c.severity_code AS "severityCode",
            c.department, c.owner_user_id AS "ownerUserId", u.display_name AS "ownerName", c.status, c.workflow_instance_id AS "workflowInstanceId",
            c.rca_method AS "rcaMethod", c.root_cause AS "rootCause", to_char(c.check_due, 'YYYY-MM-DD') AS "checkDue", c.effectiveness_note AS "effectivenessNote",
            c.closed_at AS "closedAt", c.created_at AS "createdAt"
       FROM qev.capa c JOIN kernel.app_user u ON u.id = c.owner_user_id WHERE c.id = $1`,
    [capaId],
  );
  const c = rows[0];
  if (c === undefined) throw new Error(`unknown CAPA ${capaId}`);
  const actions = await client.query<CapaView["actions"][number]>(
    `SELECT a.id AS "actionId", a.description, a.owner_user_id AS "ownerUserId", u.display_name AS "ownerName", to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate", a.status, a.evidence
       FROM qev.capa_action a JOIN kernel.app_user u ON u.id = a.owner_user_id WHERE a.capa_id = $1 ORDER BY a.due_date, a.created_at`,
    [capaId],
  );
  return { ...c, actions: actions.rows };
}

/** Records the root-cause analysis while the CAPA is under investigation (QEV-REQ-007). Needs qev.capa.work. Audited. */
export async function setRootCause(client: pg.ClientBase, input: { capaId: string; method: "5_why" | "fishbone" | "5m1e" | "other"; rootCause: string }): Promise<void> {
  await requirePermission(client, "qev.capa.work");
  const c = await getCapa(client, input.capaId);
  if (c.status !== "investigation") throw new Error("the root cause can be changed only during investigation");
  const method = z.enum(["5_why", "fishbone", "5m1e", "other"]).parse(input.method);
  if (input.rootCause.trim() === "") throw new Error("describe the root cause");
  await client.query(`UPDATE qev.capa SET rca_method = $2, root_cause = $3 WHERE id = $1`, [c.capaId, method, input.rootCause.trim()]);
  await appendAuditEvent(client, { action: "qev.capa.root_cause", recordType: "qev.capa", recordId: c.capaId, before: { method: c.rcaMethod, rootCause: c.rootCause }, after: { method, rootCause: input.rootCause.trim() } });
}

/** Adds an action (during investigation or implementation) with an owner, due date and reminder (QEV-REQ-007). */
export async function addCapaAction(client: pg.ClientBase, input: { capaId: string; description: string; ownerUserId: string; dueDate: string }): Promise<string> {
  await requirePermission(client, "qev.capa.work");
  const c = await getCapa(client, input.capaId);
  if (c.status !== "investigation" && c.status !== "implementation") throw new Error("actions can be added during investigation or implementation");
  if (input.description.trim() === "") throw new Error("describe the action");
  date.parse(input.dueDate);
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [input.ownerUserId])).rowCount === 0) throw new Error("the owner must be an active user");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO qev.capa_action (tenant_id, capa_id, description, owner_user_id, due_date) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4) RETURNING id`,
    [c.capaId, input.description.trim(), input.ownerUserId, input.dueDate],
  );
  const actionId = (rows as [{ id: string }])[0].id;
  await scheduleDueItem(client, {
    kind: "qev.capa_action",
    recordType: "qev.capa_action",
    recordId: actionId,
    title: `CAPA action due: ${c.number}`,
    link: `/quality/capa/${c.capaId}`,
    dueAt: new Date(`${input.dueDate}T00:00:00Z`),
    reminderDays: [0],
    assigneeUserId: input.ownerUserId,
  });
  await appendAuditEvent(client, { action: "qev.capa.action_added", recordType: "qev.capa", recordId: c.capaId, after: { actionId, description: input.description.trim(), ownerUserId: input.ownerUserId, dueDate: input.dueDate } });
  return actionId;
}

/** Completes an action with evidence during implementation: its owner or QA (QEV-REQ-007). Audited. */
export async function completeCapaAction(client: pg.ClientBase, input: { actionId: string; evidence: string }): Promise<void> {
  const me = (await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`)).rows[0]?.id ?? null;
  if (me === null) throw new Error("permission denied: no signed-in user");
  const { rows } = await client.query<{ capa_id: string; owner_user_id: string; status: string }>(`SELECT capa_id, owner_user_id, status FROM qev.capa_action WHERE id = $1 FOR UPDATE`, [input.actionId]);
  const a = rows[0];
  if (a === undefined) throw new Error(`unknown action ${input.actionId}`);
  if (a.owner_user_id !== me && !(await hasPermission(client, me, "qev.capa.verify"))) throw new Error("permission denied: only the action owner or QA completes it");
  const c = await getCapa(client, a.capa_id);
  if (c.status !== "implementation") throw new Error("actions are completed during implementation");
  if (a.status !== "open") throw new Error("this action is already done");
  if (input.evidence.trim() === "") throw new Error("describe the evidence");
  await client.query(`UPDATE qev.capa_action SET status = 'done', evidence = $2, completed_at = now() WHERE id = $1`, [input.actionId, input.evidence.trim()]);
  await completeDueItem(client, { kind: "qev.capa_action", recordType: "qev.capa_action", recordId: input.actionId });
  await appendAuditEvent(client, { action: "qev.capa.action_done", recordType: "qev.capa", recordId: c.capaId, after: { actionId: input.actionId, evidence: input.evidence.trim() } });
}

export type CapaAction = "submit_plan" | "approve_plan" | "return_plan" | "complete" | "effective" | "not_effective" | "close" | "cancel";
export type CapaActionResult = { ok: true; status: CapaStatus } | { ok: false; code: RefusalCode | "invalid"; message: string };

/**
 * Moves a CAPA through its workflow (QEV-REQ-007, 008). `complete` schedules the effectiveness check after the tenant
 * delay or on `checkDue`; `effective` / `not_effective` need the check date reached and a note; `not_effective`
 * re-opens the investigation and tells the owner; `close` publishes qev.capa.closed.
 */
export async function actOnCapa(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { capaId: string; action: CapaAction; signature?: { credentials: { password: string } }; reason?: string; checkDue?: string; note?: string },
): Promise<CapaActionResult> {
  const c = await getCapa(client, input.capaId);
  let checkDue: string | null = null;
  if (input.action === "complete") {
    const { effectivenessDelayDays } = await qevSettings(client);
    if (effectivenessDelayDays !== null) {
      checkDue = (await client.query<{ d: string }>(`SELECT to_char(current_date + $1::int, 'YYYY-MM-DD') AS d`, [effectivenessDelayDays])).rows[0]?.d as string;
    } else if (input.checkDue === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(input.checkDue)) {
      return { ok: false, code: "invalid", message: "set the date of the effectiveness check (no delay is configured)" };
    } else {
      checkDue = input.checkDue;
    }
  }
  const note = input.action === "effective" ? (input.note ?? "").trim() : input.action === "not_effective" ? (input.reason ?? "").trim() : "";
  if (input.action === "effective" && note === "") return { ok: false, code: "invalid", message: "describe the evidence of effectiveness" };
  const result = await transition(client, deps, {
    instanceId: c.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content: { number: c.number, problem: c.problem, rootCause: c.rootCause, actions: c.actions.map((a) => ({ description: a.description, status: a.status, evidence: a.evidence })), note },
    recordVersion: 1,
    gateContext: { capaId: c.capaId },
  });
  if (!result.ok) {
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((r): r is string => Boolean(r));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as CapaStatus;
  await client.query(
    `UPDATE qev.capa SET status = $2, check_due = COALESCE($3::date, check_due), effectiveness_note = CASE WHEN $4 <> '' THEN $4 ELSE effectiveness_note END,
            closed_at = CASE WHEN $2 = 'closed' THEN now() END WHERE id = $1`,
    [c.capaId, status, checkDue, note],
  );
  if (checkDue !== null) {
    await scheduleDueItem(client, {
      kind: "qev.effectiveness_check",
      recordType: "qev.capa",
      recordId: c.capaId,
      title: `CAPA effectiveness check due: ${c.number}`,
      link: `/quality/capa/${c.capaId}`,
      dueAt: new Date(`${checkDue}T00:00:00Z`),
      reminderDays: [0],
      assigneePermission: "qev.capa.verify",
    });
  }
  if (input.action === "effective" || input.action === "not_effective") {
    await completeDueItem(client, { kind: "qev.effectiveness_check", recordType: "qev.capa", recordId: c.capaId });
  }
  if (input.action === "not_effective") {
    await createNotifications(client, { userIds: [c.ownerUserId], kind: "qev.capa_reopened", title: `CAPA not effective, re-opened: ${c.number}`, link: `/quality/capa/${c.capaId}`, dedupeKey: `qev:capa:${c.capaId}:reopen:${Date.now()}` });
  }
  if (status === "closed") await publishEvent(client, { type: "qev.capa.closed", version: 1, payload: { capaId: c.capaId, number: c.number, ncId: c.ncId } });
  return { ok: true, status };
}

export interface CapaListItem {
  capaId: string;
  number: string;
  kind: "corrective" | "preventive";
  sourceType: string;
  sourceRef: string | null;
  problem: string;
  department: string | null;
  ownerName: string;
  status: CapaStatus;
  checkDue: string | null;
  overdue: boolean;
}

/** The CAPA register, newest first; overdue = an open action past its date or an effectiveness check past due (QEV-REQ-009). */
export async function listCapas(client: pg.ClientBase): Promise<CapaListItem[]> {
  const { rows } = await client.query<CapaListItem>(
    `SELECT c.id AS "capaId", c.number, c.kind, c.source_type AS "sourceType", c.source_ref AS "sourceRef", c.problem, c.department, u.display_name AS "ownerName", c.status,
            to_char(c.check_due, 'YYYY-MM-DD') AS "checkDue",
            (EXISTS (SELECT 1 FROM qev.capa_action a WHERE a.capa_id = c.id AND a.status = 'open' AND a.due_date < current_date)
              OR (c.status = 'effectiveness' AND c.check_due < current_date)) AS overdue
       FROM qev.capa c JOIN kernel.app_user u ON u.id = c.owner_user_id ORDER BY c.created_at DESC, c.number DESC`,
  );
  return rows;
}
