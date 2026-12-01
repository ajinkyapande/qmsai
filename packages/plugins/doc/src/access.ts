import { appendAuditEvent } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { getRevision, type RevisionView } from "./documents";
import { requirePermission, signedInUser, userMay } from "./permissions";
import { scheduleReview } from "./review-schedule";

const Scope = z.object({
  roleKey: z.string().min(1),
  scopes: z.array(z.object({ typeCode: z.string().min(1), department: z.string().min(1) })),
});

/**
 * Limits a role's DOC permissions to document types and departments ("*" = any) (DOC-REQ-092). An empty list makes the
 * role apply to all documents again. Needs doc.admin. Audited.
 */
export async function setRoleScope(client: pg.ClientBase, input: z.input<typeof Scope>): Promise<void> {
  await requirePermission(client, "doc.admin");
  const r = Scope.parse(input);
  const role = await client.query(`SELECT 1 FROM kernel.role WHERE key = $1`, [r.roleKey]);
  if (role.rowCount === 0) throw new Error(`unknown role ${r.roleKey}`);
  await client.query(`DELETE FROM doc.role_scope WHERE role_key = $1`, [r.roleKey]);
  for (const s of r.scopes) {
    await client.query(`INSERT INTO doc.role_scope (tenant_id, role_key, type_code, department) VALUES (kernel.current_tenant_id(), $1, $2, $3)`, [
      r.roleKey,
      s.typeCode,
      s.department,
    ]);
  }
  await appendAuditEvent(client, { action: "doc.role_scope.set", recordType: "kernel.role", recordId: r.roleKey, after: { scopes: r.scopes } });
}

const WORKFLOW_PERMISSIONS = ["doc.revision.author", "doc.revision.check", "doc.revision.approve"];
const OLD = ["superseded", "obsolete", "withdrawn"];

/**
 * Opens a revision for the signed-in user (DOC-REQ-050): the effective revision is open to everyone in the tenant;
 * revisions in the approval workflow to the people who may act on them; superseded, obsolete and withdrawn revisions
 * only with doc.revision.view_superseded. All checks respect type/department scopes (DOC-REQ-092).
 */
export async function viewRevision(client: pg.ClientBase, revisionId: string): Promise<RevisionView> {
  const rev = await getRevision(client, revisionId);
  const userId = await signedInUser(client, "doc.revision.view");
  const disposed = await client.query(`SELECT 1 FROM doc.revision WHERE id = $1 AND disposed_at IS NOT NULL`, [revisionId]);
  if ((disposed.rowCount as number) > 0) throw new Error("this revision was disposed after its retention period");
  const scope = { typeCode: rev.typeCode, department: rev.department };
  if (rev.status === "effective") return rev;
  if (OLD.includes(rev.status)) {
    if (!(await userMay(client, userId, "doc.revision.view_superseded", scope))) {
      throw new Error("permission denied: doc.revision.view_superseded (this revision is no longer current)");
    }
    return rev;
  }
  for (const permission of WORKFLOW_PERMISSIONS) if (await userMay(client, userId, permission, scope)) return rev;
  throw new Error("permission denied: this revision is not effective yet; only people in its approval workflow can open it");
}

/**
 * Reassigns a document to a new owner, e.g. when someone leaves (DOC-REQ-095). The open periodic review moves with it;
 * signatures and history are untouched. Needs doc.admin and a reason. Audited.
 */
export async function reassignOwner(client: pg.ClientBase, input: { documentId: string; newOwnerUserId: string; reason: string }): Promise<void> {
  await requirePermission(client, "doc.admin");
  const reason = input.reason.trim();
  if (reason === "") throw new Error("a reason is required");
  const doc = await client.query<{ owner_user_id: string | null }>(`SELECT owner_user_id FROM doc.document WHERE id = $1 FOR UPDATE`, [input.documentId]);
  const current = doc.rows[0];
  if (current === undefined) throw new Error(`unknown document ${input.documentId}`);
  const owner = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [input.newOwnerUserId]);
  if (owner.rowCount === 0) throw new Error("the new owner must be an active user");
  await client.query(`UPDATE doc.document SET owner_user_id = $2 WHERE id = $1`, [input.documentId, input.newOwnerUserId]);
  // The open periodic review of the effective revision follows the document.
  const open = await client.query<{ id: string; due: string }>(
    `SELECT r.id, to_char(di.due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS due
       FROM doc.revision r JOIN kernel.due_item di ON di.record_id = r.id::text AND di.kind = 'doc.periodic_review' AND di.status = 'open'
      WHERE r.document_id = $1 AND r.status = 'effective'`,
    [input.documentId],
  );
  for (const item of open.rows) await scheduleReview(client, await getRevision(client, item.id), item.due);
  await appendAuditEvent(client, {
    action: "doc.document.owner_changed",
    recordType: "doc.document",
    recordId: input.documentId,
    before: { ownerUserId: current.owner_user_id },
    after: { ownerUserId: input.newOwnerUserId },
    reason,
  });
}
