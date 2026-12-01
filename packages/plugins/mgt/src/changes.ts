import { appendAuditEvent, createNotifications, nextNumber, publishEvent, scheduleDueItem, startWorkflow, transition, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { assessorsOf, holdersOf } from "./people";
import { requirePermission } from "./permissions";

const Fields = z.object({
  typeCode: z.string().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  impacted: z.array(z.string().trim().min(1)).default([]),
  riskAssessment: z.string().trim().min(1),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD"),
  resources: z.string().trim().default(""),
});
export type ChangeFields = z.input<typeof Fields>;

export interface ChangeView {
  changeId: string;
  number: string;
  typeCode: string;
  typeName: string;
  title: string;
  description: string;
  reason: string;
  impacted: string[];
  riskAssessment: string;
  targetDate: string;
  resources: string;
  functions: string[];
  initiatorUserId: string;
  status: "draft" | "assessment" | "implementation" | "closed" | "rejected" | "cancelled";
  workflowInstanceId: string;
  approvedAt: Date | null;
  closureEvidence: string | null;
  closedAt: Date | null;
  assessments: { functionKey: string; functionName: string; assessorName: string; qmsImpact: string; deviceImpact: string; authorityNotification: boolean; comments: string | null; assessedAt: Date }[];
  actions: { actionId: string; kind: string; title: string; ownerUserId: string; ownerName: string; dueDate: string; docNumber: string | null; status: "open" | "done" | "cancelled"; evidence: string | null }[];
}

/** Raises a change request (MGT-REQ-002): numbered from the tenant scheme; its type fixes the assessing functions. */
export async function raiseChange(client: pg.ClientBase, input: ChangeFields): Promise<{ changeId: string; number: string }> {
  const userId = await requirePermission(client, "mgt.change.raise");
  const f = Fields.parse(input);
  const settings = await client.query<{ numbering_scheme: string }>(`SELECT numbering_scheme FROM mgt.settings`);
  const scheme = settings.rows[0]?.numbering_scheme;
  if (scheme === undefined) throw new Error("change control is not installed for this tenant");
  const type = await client.query<{ functions: string[] }>(`SELECT functions FROM mgt.change_type WHERE code = $1`, [f.typeCode]);
  const t = type.rows[0];
  if (t === undefined) throw new Error(`unknown change type ${f.typeCode}`);
  const number = await nextNumber(client, scheme);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.change (tenant_id, number, type_code, title, description, reason, impacted, risk_assessment, target_date, resources, functions, initiator_user_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [number, f.typeCode, f.title, f.description, f.reason, f.impacted, f.riskAssessment, f.targetDate, f.resources, t.functions, userId],
  );
  const changeId = (rows as [{ id: string }])[0].id;
  const wf = await startWorkflow(client, { workflowKey: "mgt.change", recordType: "mgt.change", recordId: changeId });
  await client.query(`UPDATE mgt.change SET workflow_instance_id = $2 WHERE id = $1`, [changeId, wf.id]);
  await appendAuditEvent(client, { action: "mgt.change.raised", recordType: "mgt.change", recordId: changeId, after: { number, ...f } });
  return { changeId, number };
}

/** Edits a draft change; only its initiator, only while it is a draft (MGT-REQ-002). Audited with before/after. */
export async function editChange(client: pg.ClientBase, input: { changeId: string } & Omit<ChangeFields, "typeCode">): Promise<void> {
  const userId = await requirePermission(client, "mgt.change.raise");
  const before = await getChange(client, input.changeId);
  if (before.status !== "draft") throw new Error("only a draft change can be edited");
  if (before.initiatorUserId !== userId) throw new Error("only the initiator can edit this draft");
  const f = Fields.parse({ ...input, typeCode: before.typeCode });
  await client.query(
    `UPDATE mgt.change SET title = $2, description = $3, reason = $4, impacted = $5, risk_assessment = $6, target_date = $7, resources = $8 WHERE id = $1`,
    [input.changeId, f.title, f.description, f.reason, f.impacted, f.riskAssessment, f.targetDate, f.resources],
  );
  await appendAuditEvent(client, {
    action: "mgt.change.edited",
    recordType: "mgt.change",
    recordId: input.changeId,
    before: { title: before.title, description: before.description, targetDate: before.targetDate },
    after: f,
  });
}

/** A change with its assessments and actions. */
export async function getChange(client: pg.ClientBase, changeId: string): Promise<ChangeView> {
  const { rows } = await client.query<Omit<ChangeView, "assessments" | "actions">>(
    `SELECT c.id AS "changeId", c.number, c.type_code AS "typeCode", t.name AS "typeName", c.title, c.description, c.reason, c.impacted,
            c.risk_assessment AS "riskAssessment", to_char(c.target_date, 'YYYY-MM-DD') AS "targetDate", c.resources, c.functions,
            c.initiator_user_id AS "initiatorUserId", c.status, c.workflow_instance_id AS "workflowInstanceId", c.approved_at AS "approvedAt",
            c.closure_evidence AS "closureEvidence", c.closed_at AS "closedAt"
       FROM mgt.change c JOIN mgt.change_type t ON t.tenant_id = c.tenant_id AND t.code = c.type_code WHERE c.id = $1`,
    [changeId],
  );
  const c = rows[0];
  if (c === undefined) throw new Error(`unknown change ${changeId}`);
  const assessments = await client.query<ChangeView["assessments"][number]>(
    `SELECT a.function_key AS "functionKey", f.name AS "functionName", u.display_name AS "assessorName", a.qms_impact AS "qmsImpact",
            a.device_impact AS "deviceImpact", a.authority_notification AS "authorityNotification", a.comments, a.assessed_at AS "assessedAt"
       FROM mgt.assessment a JOIN mgt.function f ON f.key = a.function_key JOIN kernel.app_user u ON u.id = a.assessor_user_id
      WHERE a.change_id = $1 ORDER BY a.assessed_at`,
    [changeId],
  );
  const actions = await client.query<ChangeView["actions"][number]>(
    `SELECT a.id AS "actionId", a.kind, a.title, a.owner_user_id AS "ownerUserId", u.display_name AS "ownerName", to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate",
            a.doc_number AS "docNumber", a.status, a.evidence
       FROM mgt.action a JOIN kernel.app_user u ON u.id = a.owner_user_id WHERE a.change_id = $1 ORDER BY a.due_date, a.title`,
    [changeId],
  );
  return { ...c, assessments: assessments.rows, actions: actions.rows };
}

/** What the e-signatures of a change bind to. */
async function signedContent(client: pg.ClientBase, changeId: string): Promise<Record<string, unknown>> {
  const c = await getChange(client, changeId);
  return {
    number: c.number,
    typeCode: c.typeCode,
    title: c.title,
    description: c.description,
    reason: c.reason,
    impacted: c.impacted,
    riskAssessment: c.riskAssessment,
    targetDate: c.targetDate,
    assessments: c.assessments.map((a) => ({ functionKey: a.functionKey, qmsImpact: a.qmsImpact, deviceImpact: a.deviceImpact, authorityNotification: a.authorityNotification })),
    actions: c.actions.map((a) => ({ title: a.title, status: a.status, evidence: a.evidence })),
  };
}

export type ChangeAction = "submit" | "approve" | "reject" | "close" | "cancel";
export type ChangeActionResult =
  | { ok: true; status: ChangeView["status"] }
  | { ok: false; code: RefusalCode | "evidence_required"; message: string };

const notify = (client: pg.ClientBase, userIds: string[], kind: string, title: string, changeId: string, key: string) =>
  createNotifications(client, { userIds, kind, title, link: `/changes/${changeId}`, dedupeKey: `mgt:${changeId}:${key}` });

/**
 * Moves a change through its workflow (MGT-REQ-003..007): submit (to the assessing functions), approve or reject (QA
 * Head; approval needs every assessment and generates the action checklist), close (QA Head; every action done, with
 * closure evidence), cancel. Signatures bind to the change content.
 */
export async function actOnChange(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { changeId: string; action: ChangeAction; signature?: { credentials: { password: string } }; reason?: string; closureEvidence?: string },
): Promise<ChangeActionResult> {
  const c = await getChange(client, input.changeId);
  const evidence = input.closureEvidence?.trim() ?? "";
  if (input.action === "close" && evidence === "") return { ok: false, code: "evidence_required", message: "describe the closure evidence" };
  const result = await transition(client, deps, {
    instanceId: c.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content: await signedContent(client, c.changeId),
    recordVersion: 1,
    gateContext: { changeId: c.changeId },
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  const status = result.instance.state as ChangeView["status"];
  // One update: once the status is final the row is locked (mgt.change_final), so closure data goes in with it.
  await client.query(
    `UPDATE mgt.change SET status = $2,
            closure_evidence = CASE WHEN $3 THEN $4 ELSE closure_evidence END,
            closed_at = CASE WHEN $3 THEN now() ELSE closed_at END
      WHERE id = $1`,
    [c.changeId, status, input.action === "close", evidence],
  );

  if (input.action === "submit") {
    await notify(client, await assessorsOf(client, c.functions), "mgt.assessment_requested", `Impact assessment requested: ${c.number}`, c.changeId, "submit");
  } else if (input.action === "approve") {
    await client.query(`UPDATE mgt.change SET approved_at = now() WHERE id = $1`, [c.changeId]);
    const template = await client.query<{ action_template: { kind: string; title: string }[] }>(`SELECT action_template FROM mgt.change_type WHERE code = $1`, [c.typeCode]);
    for (const a of (template.rows as [{ action_template: { kind: string; title: string }[] }])[0].action_template) {
      await insertAction(client, c, { kind: a.kind, title: a.title, ownerUserId: c.initiatorUserId, dueDate: c.targetDate, docNumber: null });
    }
    await publishEvent(client, { type: "mgt.change.approved", version: 1, payload: { changeId: c.changeId, number: c.number, typeCode: c.typeCode } });
  } else if (input.action === "close") {
    await publishEvent(client, { type: "mgt.change.closed", version: 1, payload: { changeId: c.changeId, number: c.number } });
  }
  if (["approve", "reject", "close", "cancel"].includes(input.action)) {
    const word = { approve: "Approved", reject: "Rejected", close: "Closed", cancel: "Cancelled" }[input.action as "approve" | "reject" | "close" | "cancel"];
    await notify(client, [c.initiatorUserId], `mgt.change_${status}`, `${word}: ${c.number}`, c.changeId, input.action);
  }
  return { ok: true, status };
}

/** Internal: adds an action with its due item and tells the owner. */
export async function insertAction(
  client: pg.ClientBase,
  c: Pick<ChangeView, "changeId" | "number">,
  a: { kind: string; title: string; ownerUserId: string; dueDate: string; docNumber: string | null },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.action (tenant_id, change_id, kind, title, owner_user_id, due_date, doc_number) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6) RETURNING id`,
    [c.changeId, a.kind, a.title, a.ownerUserId, a.dueDate, a.docNumber],
  );
  const actionId = (rows as [{ id: string }])[0].id;
  await scheduleDueItem(client, {
    kind: "mgt.change_action",
    recordType: "mgt.action",
    recordId: actionId,
    title: `Change action due: ${c.number}`,
    link: `/changes/${c.changeId}`,
    dueAt: new Date(`${a.dueDate}T00:00:00Z`),
    reminderDays: [7, 0],
    assigneeUserId: a.ownerUserId,
  });
  await createNotifications(client, { userIds: [a.ownerUserId], kind: "mgt.action_assigned", title: `Change action assigned: ${c.number}`, link: `/changes/${c.changeId}`, dedupeKey: `mgt:action:${actionId}` });
  await appendAuditEvent(client, { action: "mgt.action.added", recordType: "mgt.change", recordId: c.changeId, after: { actionId, ...a } });
  return actionId;
}

/** Tells the QA Heads that a change waits for them (all assessments in, or all actions finished). */
export async function notifyApprovers(client: pg.ClientBase, c: Pick<ChangeView, "changeId" | "number">, what: "disposition" | "closure"): Promise<void> {
  await notify(client, await holdersOf(client, "mgt.change.approve"), `mgt.ready_for_${what}`, `Change ready for ${what}: ${c.number}`, c.changeId, `ready-${what}`);
}

export interface ChangeListItem {
  changeId: string;
  number: string;
  title: string;
  typeName: string;
  status: ChangeView["status"];
  targetDate: string;
  openActions: number;
}

/** The change register, newest first (MGT-REQ-008). */
export async function listChanges(client: pg.ClientBase): Promise<ChangeListItem[]> {
  const { rows } = await client.query<ChangeListItem>(
    `SELECT c.id AS "changeId", c.number, c.title, t.name AS "typeName", c.status, to_char(c.target_date, 'YYYY-MM-DD') AS "targetDate",
            (SELECT count(*)::int FROM mgt.action a WHERE a.change_id = c.id AND a.status = 'open') AS "openActions"
       FROM mgt.change c JOIN mgt.change_type t ON t.tenant_id = c.tenant_id AND t.code = c.type_code
      ORDER BY c.created_at DESC, c.number DESC`,
  );
  return rows;
}

export interface ChangeTask {
  changeId: string;
  number: string;
  title: string;
  task: "assess" | "approve" | "act" | "close";
  detail: string;
}

/** What the user has to do on changes (MGT-REQ-008): assessments for their functions, their open actions, approvals and closures. */
export async function listMyChangeTasks(client: pg.ClientBase, userId: string): Promise<ChangeTask[]> {
  const { rows } = await client.query<ChangeTask>(
    `SELECT c.id AS "changeId", c.number, c.title, 'assess' AS task, f.name AS detail
       FROM mgt.change c JOIN mgt.function f ON f.key = ANY(c.functions)
      WHERE c.status = 'assessment'
        AND NOT EXISTS (SELECT 1 FROM mgt.assessment a WHERE a.change_id = c.id AND a.function_key = f.key)
        AND EXISTS (SELECT 1 FROM kernel.user_role ur WHERE ur.user_id = $1 AND ur.role_key = f.role_key)
        AND EXISTS (SELECT 1 FROM kernel.user_role r2 JOIN kernel.role_permission rp ON rp.role_key = r2.role_key WHERE r2.user_id = $1 AND rp.permission = 'mgt.change.assess')
     UNION ALL
     SELECT c.id, c.number, c.title, 'act', a.title FROM mgt.action a JOIN mgt.change c ON c.id = a.change_id
      WHERE a.owner_user_id = $1 AND a.status = 'open' AND c.status = 'implementation'
     UNION ALL
     SELECT c.id, c.number, c.title, CASE c.status WHEN 'assessment' THEN 'approve' ELSE 'close' END, ''
       FROM mgt.change c
      WHERE EXISTS (SELECT 1 FROM kernel.user_role r3 JOIN kernel.role_permission rp ON rp.role_key = r3.role_key WHERE r3.user_id = $1 AND rp.permission = 'mgt.change.approve')
        AND ((c.status = 'assessment' AND NOT EXISTS (SELECT 1 FROM unnest(c.functions) fk WHERE NOT EXISTS (SELECT 1 FROM mgt.assessment a WHERE a.change_id = c.id AND a.function_key = fk)))
          OR (c.status = 'implementation' AND NOT EXISTS (SELECT 1 FROM mgt.action a WHERE a.change_id = c.id AND a.status = 'open')))
     ORDER BY 2, 4`,
    [userId],
  );
  return rows;
}

export interface ChangeAuditEntry {
  at: Date;
  actorName: string | null;
  action: string;
  reason: string | null;
}

/** The audit trail of one change: its own events and its workflow's, oldest first (MGT-REQ-008). */
export async function changeAuditTrail(client: pg.ClientBase, changeId: string): Promise<ChangeAuditEntry[]> {
  const c = await getChange(client, changeId);
  const { rows } = await client.query<ChangeAuditEntry>(
    `SELECT e.occurred_at AS at, u.display_name AS "actorName", e.action, e.reason
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id
      WHERE e.record_id IN ($1, $2) ORDER BY e.seq`,
    [c.changeId, c.workflowInstanceId],
  );
  return rows;
}
