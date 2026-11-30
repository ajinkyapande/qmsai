import { completeDueItem, scheduleDueItem } from "@qms/kernel";
import type pg from "pg";

const DAY_MS = 86_400_000;
export const REVIEW_KIND = "doc.periodic_review";

export interface ReviewSettings {
  noChangeMode: "new_revision" | "renew_due_date";
  reminderDays: number[];
  escalateAfterDays: number | null;
  escalateToPermission: string | null;
}

/** The tenant's periodic review settings, or null while the tenant has not decided (Q-036). */
export async function reviewSettings(client: pg.ClientBase): Promise<ReviewSettings | null> {
  const { rows } = await client.query<{ mode: ReviewSettings["noChangeMode"] | null; days: number[]; after: number | null; perm: string | null }>(
    `SELECT periodic_no_change_mode AS mode, review_reminder_days AS days, review_escalate_after_days AS after,
            review_escalate_permission AS perm FROM doc.settings`,
  );
  const row = rows[0];
  return row?.mode ? { noChangeMode: row.mode, reminderDays: row.days, escalateAfterDays: row.after, escalateToPermission: row.perm } : null;
}

/**
 * Schedules the periodic review of an effective revision for the document owner on its due date (DOC-REQ-043),
 * with the tenant's reminders and escalation (none while unconfigured).
 */
export async function scheduleReview(
  client: pg.ClientBase,
  rev: { revisionId: string; documentId: string; docNumber: string; revisionNo: number },
  dueDate: string,
): Promise<void> {
  const settings = await reviewSettings(client);
  const owner = await client.query<{ owner_user_id: string }>(`SELECT owner_user_id FROM doc.document WHERE id = $1`, [rev.documentId]);
  const dueAt = new Date(`${dueDate}T00:00:00Z`);
  const escalateAfter = settings?.escalateAfterDays ?? null;
  await scheduleDueItem(client, {
    kind: REVIEW_KIND,
    recordType: "doc.revision",
    recordId: rev.revisionId,
    title: `Periodic review of ${rev.docNumber} Rev ${String(rev.revisionNo).padStart(2, "0")}`,
    link: `/documents/${rev.revisionId}`,
    dueAt,
    reminderDays: settings?.reminderDays ?? [],
    assigneeUserId: (owner.rows as [{ owner_user_id: string }])[0].owner_user_id,
    escalateAt: escalateAfter === null ? null : new Date(dueAt.getTime() + escalateAfter * DAY_MS),
    escalateToPermission: settings?.escalateToPermission ?? null,
  });
}

/** Closes the review due item of a revision (superseded, withdrawn, or review done). */
export async function closeReview(client: pg.ClientBase, revisionId: string, status: "done" | "cancelled"): Promise<void> {
  await completeDueItem(client, { kind: REVIEW_KIND, recordType: "doc.revision", recordId: revisionId, status });
}
