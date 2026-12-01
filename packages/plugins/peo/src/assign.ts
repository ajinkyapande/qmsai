import { appendAuditEvent, completeDueItem, createNotifications, scheduleDueItem, withTenant, type DomainEvent, type Subscriber } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requiredTrainees } from "./matrix";
import { trainingSettings, type TrainingSettings } from "./settings";

export const TRAINING_KIND = "peo.training";

/** Revision facts carried by doc.revision.approved / .effective (DOC-REQ-094, 099). */
const RevisionFacts = z.object({
  documentId: z.uuid(),
  docNumber: z.string(),
  revisionId: z.uuid(),
  revisionNo: z.number().int(),
  documentTypeCode: z.string(),
  department: z.string().nullable(),
  trainingRequired: z.boolean(),
  effectiveDate: z.string(),
});
const RevisionRef = z.object({ revisionId: z.uuid() });

interface TrackedRevision {
  revision_id: string;
  doc_number: string;
  revision_no: number;
  document_type_code: string;
  department: string | null;
  training_required: boolean;
  status: "approved" | "effective" | "closed";
}

const eligible = (settings: TrainingSettings, status: TrackedRevision["status"]) =>
  status === "effective" || (status === "approved" && settings.assignOn === "approved");

/**
 * Creates the missing training assignments of a revision for everyone the matrix names (PEO-REQ-010), each with a
 * kernel due item. Existing assignments are left alone, so running it again changes nothing. Returns how many were created.
 */
async function assignRevision(client: pg.ClientBase, rev: TrackedRevision, settings: TrainingSettings): Promise<number> {
  const created: string[] = [];
  for (const userId of await requiredTrainees(client, rev.document_type_code, rev.department)) {
    const { rows } = await client.query<{ id: string; due: string }>(
      `INSERT INTO peo.assignment (tenant_id, revision_id, user_id, due_date)
       VALUES (kernel.current_tenant_id(), $1, $2, current_date + $3::int)
       ON CONFLICT (revision_id, user_id) DO NOTHING
       RETURNING id, to_char(due_date, 'YYYY-MM-DD') AS due`,
      [rev.revision_id, userId, settings.dueDays],
    );
    const row = rows[0];
    if (row === undefined) continue;
    await scheduleDueItem(client, {
      kind: TRAINING_KIND,
      recordType: "peo.assignment",
      recordId: row.id,
      title: `Training on ${rev.doc_number} Rev ${String(rev.revision_no).padStart(2, "0")}`,
      link: `/training/${row.id}`,
      dueAt: new Date(`${row.due}T00:00:00Z`),
      reminderDays: settings.reminderDays,
      assigneeUserId: userId,
    });
    // PEO-REQ-041: the trainee hears about it at once (in the app and by e-mail).
    await createNotifications(client, {
      userIds: [userId],
      kind: "peo.training_assigned",
      title: `Training assigned: ${rev.doc_number} Rev ${String(rev.revision_no).padStart(2, "0")}, due ${row.due}`,
      link: `/training/${row.id}`,
      dedupeKey: `peo:assigned:${row.id}`,
    });
    created.push(userId);
  }
  if (created.length > 0) {
    await appendAuditEvent(client, {
      action: "peo.training.assigned",
      recordType: "peo.revision",
      recordId: rev.revision_id,
      recordVersion: rev.revision_no,
      after: { userIds: created },
    });
  }
  return created.length;
}

async function trackRevision(client: pg.ClientBase, event: DomainEvent, status: "approved" | "effective"): Promise<void> {
  const f = RevisionFacts.parse(event.payload);
  // A late "approved" never turns an effective or closed revision back.
  const { rows } = await client.query<TrackedRevision>(
    `INSERT INTO peo.revision (tenant_id, revision_id, document_id, doc_number, revision_no, document_type_code, department,
                               training_required, effective_date, status)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (revision_id) DO UPDATE SET
       status = CASE WHEN peo.revision.status = 'approved' THEN EXCLUDED.status ELSE peo.revision.status END
     RETURNING *`,
    [f.revisionId, f.documentId, f.docNumber, f.revisionNo, f.documentTypeCode, f.department, f.trainingRequired, f.effectiveDate, status],
  );
  const rev = (rows as [TrackedRevision])[0];
  const settings = await trainingSettings(client);
  if (settings !== null && rev.training_required && eligible(settings, rev.status)) await assignRevision(client, rev, settings);
}

/** A superseded or obsolete revision: open assignments are cancelled, completed ones kept (PEO-REQ-012). */
async function closeRevision(client: pg.ClientBase, event: DomainEvent): Promise<void> {
  const { revisionId } = RevisionRef.parse(event.payload);
  await client.query(`UPDATE peo.revision SET status = 'closed' WHERE revision_id = $1`, [revisionId]);
  const cancelled = await client.query<{ id: string }>(
    `UPDATE peo.assignment SET status = 'cancelled' WHERE revision_id = $1 AND status = 'open' RETURNING id`,
    [revisionId],
  );
  for (const { id } of cancelled.rows) {
    await completeDueItem(client, { kind: TRAINING_KIND, recordType: "peo.assignment", recordId: id, status: "cancelled" });
  }
  if (cancelled.rows.length > 0) {
    await appendAuditEvent(client, {
      action: "peo.training.cancelled",
      recordType: "peo.revision",
      recordId: revisionId,
      after: { assignmentIds: cancelled.rows.map((r) => r.id) },
    });
  }
}

/** Event subscriber for kernel dispatchEvents: keeps PEO's revision facts and assignments in step with DOC. */
export const peoSubscriber: Subscriber = {
  name: "peo.training",
  types: ["doc.revision.approved", "doc.revision.effective", "doc.revision.superseded", "doc.revision.obsoleted"],
  async handle(client, event) {
    if (event.type === "doc.revision.approved") await trackRevision(client, event, "approved");
    else if (event.type === "doc.revision.effective") await trackRevision(client, event, "effective");
    else await closeRevision(client, event);
  },
};

/**
 * Daily job (PEO-REQ-011): assigns training that is missing for revisions at or past the configured point, e.g. for
 * users who received a matrix role later. Idempotent. Returns how many assignments were created.
 */
export async function reconcileAssignments(pool: pg.Pool, tenantId: string): Promise<{ assigned: number }> {
  return withTenant(pool, { tenantId }, async (c) => {
    const settings = await trainingSettings(c);
    if (settings === null) return { assigned: 0 };
    const { rows } = await c.query<TrackedRevision>(
      `SELECT * FROM peo.revision WHERE training_required AND status <> 'closed' ORDER BY doc_number, revision_no`,
    );
    let assigned = 0;
    for (const rev of rows) if (eligible(settings, rev.status)) assigned += await assignRevision(c, rev, settings);
    return { assigned };
  });
}
