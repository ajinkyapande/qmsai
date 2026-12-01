import type pg from "pg";
import { requirePermission } from "./permissions";

export interface AuditEntry {
  seq: number;
  at: Date;
  actorName: string | null;
  action: string;
  recordType: string;
  recordId: string;
  recordVersion: number | null;
  reason: string | null;
  after: unknown;
}

/**
 * The audit trail of one document (DOC-REQ-093): the document, its revisions, their workflow steps, signatures and
 * files, oldest first. Needs doc.admin. Read from the kernel's hash-chained trail; nothing here can change it.
 */
export async function documentAuditTrail(client: pg.ClientBase, documentId: string): Promise<AuditEntry[]> {
  await requirePermission(client, "doc.admin");
  const doc = await client.query(`SELECT 1 FROM doc.document WHERE id = $1`, [documentId]);
  if (doc.rowCount === 0) throw new Error(`unknown document ${documentId}`);
  const { rows } = await client.query<AuditEntry & { seq: string }>(
    `WITH revs AS (SELECT id, workflow_instance_id, pdf_file_id, source_file_id FROM doc.revision WHERE document_id = $1),
          ids AS (
            SELECT $1::text AS id
            UNION SELECT id::text FROM revs
            UNION SELECT workflow_instance_id::text FROM revs WHERE workflow_instance_id IS NOT NULL
            UNION SELECT f.id::text FROM kernel.file_object f WHERE f.plugin = 'doc' AND f.record_id IN (SELECT id::text FROM revs))
     SELECT e.seq, e.occurred_at AS at, u.display_name AS "actorName", e.action, e.record_type AS "recordType", e.record_id AS "recordId",
            e.record_version AS "recordVersion", e.reason, e.after
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id
      WHERE e.record_id IN (SELECT id FROM ids)
      ORDER BY e.seq`,
    [documentId],
  );
  return rows.map((r) => ({ ...r, seq: Number(r.seq) }));
}
