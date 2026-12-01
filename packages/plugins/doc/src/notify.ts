import { createNotifications } from "@qms/kernel";
import type pg from "pg";
import type { RevisionView } from "./documents";

/** Active users holding a permission, minus the excluded ones. */
async function holders(client: pg.ClientBase, permission: string, exclude: string[], rev: RevisionView): Promise<string[]> {
  // Only people whose role covers this document's type and department (DOC-REQ-092).
  const { rows } = await client.query<{ id: string }>(
    `SELECT u.id FROM kernel.app_user u
      WHERE NOT (u.id = ANY($2::uuid[])) AND doc.user_may(u.id, $1, $3, $4)`,
    [permission, exclude, rev.typeCode, rev.department],
  );
  return rows.map((r) => r.id);
}

/**
 * In-app notifications (and, through the kernel Notifier, e-mails) after a successful revision action (DOC-REQ-100).
 * Approval requests go to everyone who may do the next step, except those segregation of duties excludes; decisions
 * go to the preparer (and checker for approvals). Never to the person who acted. Titles carry number and revision
 * only, never content (KER-REQ-176).
 */
export async function notifyAfterAction(
  client: pg.ClientBase,
  rev: RevisionView,
  action: string,
  actorUserId: string,
  effectiveDate: string | undefined,
): Promise<void> {
  const steps = await client.query<{ seq: number; action: string; actor_user_id: string }>(
    `SELECT seq, action, actor_user_id FROM kernel.workflow_step WHERE instance_id = $1 ORDER BY seq`,
    [rev.workflowInstanceId],
  );
  const last = (action: string) => steps.rows.filter((st) => st.action === action).at(-1)?.actor_user_id;
  const preparers = steps.rows.filter((st) => st.action === "submit").map((st) => st.actor_user_id);
  const seq = (steps.rows.at(-1) as { seq: number }).seq;
  const ref = `${rev.docNumber} Rev ${String(rev.revisionNo).padStart(2, "0")}`;
  const preparer = last("submit");

  let kind: string;
  let title: string;
  let userIds: string[];
  if (action === "submit") {
    [kind, title, userIds] = ["doc.approval_request", `Approval request: please check ${ref}`, await holders(client, "doc.revision.check", preparers, rev)];
  } else if (action === "check") {
    const checkers = steps.rows.filter((st) => st.action === "check").map((st) => st.actor_user_id);
    [kind, title, userIds] = ["doc.approval_request", `Approval request: please approve ${ref}`, await holders(client, "doc.revision.approve", [...preparers, ...checkers], rev)];
  } else if (action === "approve") {
    [kind, title, userIds] = ["doc.approved", `Approved: ${ref}, effective ${effectiveDate}`, [preparer, last("check")].filter((u): u is string => u !== undefined)];
  } else {
    const labels: Record<string, string> = { return: "Returned for changes", reject: "Rejected", withdraw: "Withdrawn" };
    [kind, title, userIds] = [`doc.${action === "return" ? "returned" : action === "reject" ? "rejected" : "withdrawn"}`, `${labels[action]}: ${ref}`, preparer === undefined ? [] : [preparer]];
  }
  const recipients = [...new Set(userIds)].filter((u) => u !== actorUserId);
  if (recipients.length === 0) return;
  await createNotifications(client, { userIds: recipients, kind, title, link: `/documents/${rev.revisionId}`, dedupeKey: `doc:${rev.revisionId}:${seq}` });
}
