import { appendAuditEvent, createNotifications, hasPermission } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import type { RevisionView } from "./documents";
import { requirePermission, signedInUser, userMay } from "./permissions";

const rev2 = (n: number) => String(n).padStart(2, "0");

/** How "read and understood" is handled (DOC-REQ-052; Q-059). Needs doc.admin. Audited. */
export async function configureReadAcknowledgement(client: pg.ClientBase, input: { mode: "off" | "all" | "when_no_training" }): Promise<void> {
  await requirePermission(client, "doc.admin");
  const mode = z.enum(["off", "all", "when_no_training"]).parse(input.mode);
  await client.query(`UPDATE doc.settings SET read_ack_mode = $1`, [mode]);
  await appendAuditEvent(client, { action: "doc.settings.read_ack", recordType: "doc.settings", recordId: "read_ack", after: { mode } });
}

/**
 * Sets a document's distribution list: roles and named users who receive each new effective revision (DOC-REQ-051).
 * Document controllers (doc.admin) or authors of that document type/department. Audited.
 */
export async function setDistribution(client: pg.ClientBase, input: { documentId: string; roleKeys: string[]; userIds: string[] }): Promise<void> {
  const userId = await signedInUser(client, "doc.revision.author");
  const doc = await client.query<{ type_code: string; department: string | null }>(`SELECT type_code, department FROM doc.document WHERE id = $1`, [input.documentId]);
  const d = doc.rows[0];
  if (d === undefined) throw new Error(`unknown document ${input.documentId}`);
  const allowed = (await hasPermission(client, userId, "doc.admin")) || (await userMay(client, userId, "doc.revision.author", { typeCode: d.type_code, department: d.department }));
  if (!allowed) throw new Error("permission denied: only the document's authors or a document controller can change its distribution");
  const roles = [...new Set(input.roleKeys)].sort();
  const users = [...new Set(input.userIds)].sort();
  const known = await client.query<{ key: string }>(`SELECT key FROM kernel.role WHERE key = ANY($1)`, [roles]);
  const unknown = roles.find((r) => !known.rows.some((k) => k.key === r));
  if (unknown !== undefined) throw new Error(`unknown role ${unknown}`);
  const active = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = ANY($1::uuid[]) AND status = 'active'`, [users]);
  if (active.rowCount !== users.length) throw new Error("named recipients must be active users");
  await client.query(`DELETE FROM doc.distribution WHERE document_id = $1`, [input.documentId]);
  for (const [kind, values] of [["role", roles], ["user", users]] as const) {
    for (const value of values) {
      await client.query(`INSERT INTO doc.distribution (tenant_id, document_id, kind, value) VALUES (kernel.current_tenant_id(), $1, $2, $3)`, [input.documentId, kind, value]);
    }
  }
  await appendAuditEvent(client, { action: "doc.distribution.set", recordType: "doc.document", recordId: input.documentId, after: { roleKeys: roles, userIds: users } });
}

/** A document's distribution list (DOC-REQ-051). */
export async function getDistribution(client: pg.ClientBase, documentId: string): Promise<{ roleKeys: string[]; userIds: string[] }> {
  const { rows } = await client.query<{ kind: "role" | "user"; value: string }>(`SELECT kind, value FROM doc.distribution WHERE document_id = $1 ORDER BY value`, [documentId]);
  return { roleKeys: rows.filter((r) => r.kind === "role").map((r) => r.value), userIds: rows.filter((r) => r.kind === "user").map((r) => r.value) };
}

/**
 * Internal, when a revision becomes effective: notifies the distribution list and, per the tenant setting, asks each
 * person to confirm "read and understood" (DOC-REQ-051, 052).
 */
export async function distributeRevision(client: pg.ClientBase, rev: RevisionView): Promise<void> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT u.id FROM kernel.app_user u
      WHERE u.status = 'active' AND (
        u.id::text IN (SELECT value FROM doc.distribution WHERE document_id = $1 AND kind = 'user')
        OR EXISTS (SELECT 1 FROM kernel.user_role ur JOIN doc.distribution dd ON dd.document_id = $1 AND dd.kind = 'role' AND dd.value = ur.role_key
                    WHERE ur.user_id = u.id))
      ORDER BY u.id`,
    [rev.documentId],
  );
  if (rows.length === 0) return;
  const settings = await client.query<{ read_ack_mode: string | null }>(`SELECT read_ack_mode FROM doc.settings`);
  const mode = settings.rows[0]?.read_ack_mode ?? null;
  const ask = mode === "all" || (mode === "when_no_training" && !rev.trainingRequired);
  const ref = `${rev.docNumber} Rev ${rev2(rev.revisionNo)}`;
  const userIds = rows.map((r) => r.id);
  if (ask) {
    for (const id of userIds) {
      await client.query(`INSERT INTO doc.acknowledgement (tenant_id, revision_id, user_id) VALUES (kernel.current_tenant_id(), $1, $2) ON CONFLICT DO NOTHING`, [rev.revisionId, id]);
    }
  }
  await createNotifications(client, {
    userIds,
    kind: "doc.distributed",
    title: `New effective revision: ${ref}, ${ask ? "please read and confirm" : "for your information"}`,
    link: `/documents/${rev.revisionId}`,
    dedupeKey: `doc:distributed:${rev.revisionId}`,
  });
}

/** Internal: open read requests of a revision that is no longer current are cancelled; confirmations stay. */
export async function cancelAcknowledgements(client: pg.ClientBase, revisionId: string): Promise<void> {
  await client.query(`UPDATE doc.acknowledgement SET status = 'cancelled' WHERE revision_id = $1 AND status = 'pending'`, [revisionId]);
}

/** The signed-in user confirms "read and understood" for an effective revision (DOC-REQ-052). Audited. */
export async function acknowledgeRevision(client: pg.ClientBase, revisionId: string): Promise<void> {
  const userId = await signedInUser(client, "doc.revision.acknowledge");
  const r = await client.query(
    `UPDATE doc.acknowledgement SET status = 'acknowledged', acknowledged_at = now() WHERE revision_id = $1 AND user_id = $2 AND status = 'pending'`,
    [revisionId, userId],
  );
  if (r.rowCount === 0) throw new Error("there is nothing to confirm for you on this revision");
  await appendAuditEvent(client, { action: "doc.revision.acknowledged", recordType: "doc.revision", recordId: revisionId, after: { userId } });
}

/** Revisions the user still has to confirm, oldest first (DOC-REQ-052). */
export async function listMyAcknowledgements(
  client: pg.ClientBase,
  userId: string,
): Promise<{ revisionId: string; docNumber: string; title: string; revisionNo: number; requestedAt: Date }[]> {
  const { rows } = await client.query<{ revisionId: string; docNumber: string; title: string; revisionNo: number; requestedAt: Date }>(
    `SELECT a.revision_id AS "revisionId", d.doc_number AS "docNumber", d.title, r.revision_no AS "revisionNo", a.requested_at AS "requestedAt"
       FROM doc.acknowledgement a JOIN doc.revision r ON r.id = a.revision_id JOIN doc.document d ON d.id = r.document_id
      WHERE a.user_id = $1 AND a.status = 'pending' ORDER BY a.requested_at, d.doc_number`,
    [userId],
  );
  return rows;
}

/** Who confirmed a revision and when (DOC-REQ-052). */
export async function acknowledgementRecord(
  client: pg.ClientBase,
  revisionId: string,
): Promise<{ userName: string; status: "pending" | "acknowledged" | "cancelled"; acknowledgedAt: Date | null }[]> {
  const { rows } = await client.query<{ userName: string; status: "pending" | "acknowledged" | "cancelled"; acknowledgedAt: Date | null }>(
    `SELECT u.display_name AS "userName", a.status, a.acknowledged_at AS "acknowledgedAt"
       FROM doc.acknowledgement a JOIN kernel.app_user u ON u.id = a.user_id WHERE a.revision_id = $1 ORDER BY u.display_name`,
    [revisionId],
  );
  return rows;
}
