import { appendAuditEvent, completeDueItem, hasPermission, type DomainEvent, type Subscriber } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { getChange, insertAction, notifyApprovers } from "./changes";
import { requirePermission } from "./permissions";

const NewAction = z.object({
  changeId: z.uuid(),
  kind: z.enum(["document", "training", "validation", "other"]),
  title: z.string().trim().min(1),
  ownerUserId: z.uuid(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  docNumber: z.string().trim().min(1).optional(),
});

async function signedIn(client: pg.ClientBase): Promise<string> {
  const me = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const userId = (me.rows as [{ id: string | null }])[0].id;
  if (userId === null) throw new Error("permission denied: no signed-in user");
  return userId;
}

async function mayManage(client: pg.ClientBase, userId: string, initiatorUserId: string): Promise<boolean> {
  return userId === initiatorUserId || (await hasPermission(client, userId, "mgt.change.approve"));
}

/** Adds an action to an approved change (MGT-REQ-005): by its initiator or a QA Head. A document number links it to DOC (MGT-REQ-006). */
export async function addAction(client: pg.ClientBase, input: z.input<typeof NewAction>): Promise<string> {
  const userId = await signedIn(client);
  const a = NewAction.parse(input);
  const c = await getChange(client, a.changeId);
  if (c.status !== "implementation") throw new Error("actions can be added only while the change is being implemented");
  if (!(await mayManage(client, userId, c.initiatorUserId))) throw new Error("permission denied: only the initiator or a QA Head can add actions");
  const owner = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [a.ownerUserId]);
  if (owner.rowCount === 0) throw new Error("the owner must be an active user");
  return insertAction(client, c, { kind: a.kind, title: a.title, ownerUserId: a.ownerUserId, dueDate: a.dueDate, docNumber: a.docNumber ?? null });
}

async function finishAction(client: pg.ClientBase, actionId: string, status: "done" | "cancelled", evidence: string, userId: string | null): Promise<void> {
  const { rows } = await client.query<{ change_id: string }>(
    `UPDATE mgt.action SET status = $2, evidence = $3, completed_by = $4, completed_at = now() WHERE id = $1 RETURNING change_id`,
    [actionId, status, evidence, userId],
  );
  const changeId = (rows as [{ change_id: string }])[0].change_id;
  await completeDueItem(client, { kind: "mgt.change_action", recordType: "mgt.action", recordId: actionId, status: status === "done" ? "done" : "cancelled" });
  await appendAuditEvent(client, { action: `mgt.action.${status}`, recordType: "mgt.change", recordId: changeId, after: { actionId, evidence } });
  const c = await getChange(client, changeId);
  if (c.actions.every((a) => a.status !== "open")) await notifyApprovers(client, c, "closure");
}

async function openAction(client: pg.ClientBase, actionId: string): Promise<{ owner_user_id: string; change_id: string }> {
  // An open action always belongs to a change in implementation: the closure gate needs every action finished.
  const { rows } = await client.query<{ owner_user_id: string; change_id: string; status: string }>(
    `SELECT a.owner_user_id, a.change_id, a.status FROM mgt.action a WHERE a.id = $1 FOR UPDATE`,
    [actionId],
  );
  const a = rows[0];
  if (a === undefined) throw new Error(`unknown action ${actionId}`);
  if (a.status !== "open") throw new Error(`this action is already ${a.status}`);
  return a;
}

/** Completes an action with evidence: its owner or a QA Head (MGT-REQ-005). Audited. */
export async function completeAction(client: pg.ClientBase, input: { actionId: string; evidence: string }): Promise<void> {
  const userId = await signedIn(client);
  const a = await openAction(client, input.actionId);
  if (a.owner_user_id !== userId && !(await hasPermission(client, userId, "mgt.change.approve"))) throw new Error("permission denied: only the owner or a QA Head can complete this action");
  const evidence = input.evidence.trim();
  if (evidence === "") throw new Error("describe the evidence");
  await finishAction(client, input.actionId, "done", evidence, userId);
}

/** Cancels an action that is not needed, with a reason: QA Heads only (MGT-REQ-005). Audited. */
export async function cancelAction(client: pg.ClientBase, input: { actionId: string; reason: string }): Promise<void> {
  const userId = await requirePermission(client, "mgt.change.approve");
  await openAction(client, input.actionId);
  if (input.reason.trim() === "") throw new Error("a reason is required");
  await finishAction(client, input.actionId, "cancelled", `Cancelled: ${input.reason.trim()}`, userId);
}

const Effective = z.object({ docNumber: z.string(), revisionNo: z.number().int(), effectiveDate: z.string() });

/**
 * DOC event subscriber (MGT-REQ-006): a new effective revision of a document completes the open document actions that
 * name it, on changes approved before the event. MGT never reads DOC tables.
 */
export const mgtSubscriber: Subscriber = {
  name: "mgt.change_actions",
  types: ["doc.revision.effective"],
  async handle(client, event: DomainEvent) {
    const e = Effective.parse(event.payload);
    const { rows } = await client.query<{ id: string }>(
      `SELECT a.id FROM mgt.action a JOIN mgt.change c ON c.id = a.change_id
        WHERE a.doc_number = $1 AND a.status = 'open' AND c.status = 'implementation' AND c.approved_at <= $2`,
      [e.docNumber, event.occurredAt],
    );
    for (const { id } of rows) {
      await finishAction(client, id, "done", `${e.docNumber} Rev ${String(e.revisionNo).padStart(2, "0")} effective ${e.effectiveDate}`, null);
    }
  },
};
