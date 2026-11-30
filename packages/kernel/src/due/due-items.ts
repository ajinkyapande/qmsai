import type pg from "pg";
import { z } from "zod";
import { createNotifications } from "../notify/notifications";
import { withTenant } from "../tenancy/with-tenant";

const DAY_MS = 86_400_000;

const DueItem = z
  .object({
    kind: z.string().min(1),
    recordType: z.string().min(1),
    recordId: z.string().min(1),
    title: z.string().min(1),
    link: z.string().min(1),
    dueAt: z.date(),
    reminderDays: z.array(z.number().int().min(0)).default([]),
    assigneeUserId: z.uuid().nullable().default(null),
    assigneePermission: z.string().min(1).nullable().default(null),
    escalateAt: z.date().nullable().default(null),
    escalateToPermission: z.string().min(1).nullable().default(null),
  })
  .refine((d) => (d.assigneeUserId === null) !== (d.assigneePermission === null), {
    message: "a due item needs exactly one assignee: a user or a permission",
  })
  .refine((d) => (d.escalateAt === null) === (d.escalateToPermission === null), {
    message: "escalation needs both escalateAt and escalateToPermission",
  });

export type DueItemInput = z.input<typeof DueItem>;

/** Creates or reschedules the open due item for a kind + record (KER-REQ-170). Returns its id. */
export async function scheduleDueItem(client: pg.ClientBase, input: DueItemInput): Promise<string> {
  const d = DueItem.parse(input);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO kernel.due_item (tenant_id, kind, record_type, record_id, title, link, due_at, reminder_days,
                                  assignee_user_id, assignee_permission, escalate_at, escalate_to_permission)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (tenant_id, kind, record_type, record_id) WHERE status = 'open' DO UPDATE SET
       title = EXCLUDED.title, link = EXCLUDED.link, due_at = EXCLUDED.due_at, reminder_days = EXCLUDED.reminder_days,
       assignee_user_id = EXCLUDED.assignee_user_id, assignee_permission = EXCLUDED.assignee_permission,
       escalate_at = EXCLUDED.escalate_at, escalate_to_permission = EXCLUDED.escalate_to_permission
     RETURNING id`,
    [
      d.kind,
      d.recordType,
      d.recordId,
      d.title,
      d.link,
      d.dueAt,
      d.reminderDays,
      d.assigneeUserId,
      d.assigneePermission,
      d.escalateAt,
      d.escalateToPermission,
    ],
  );
  return (rows as [{ id: string }])[0].id;
}

/** Closes the open due item of a kind + record (KER-REQ-171). Returns false if none was open. */
export async function completeDueItem(
  client: pg.ClientBase,
  input: { kind: string; recordType: string; recordId: string; status?: "done" | "cancelled" },
): Promise<boolean> {
  const result = await client.query(
    `UPDATE kernel.due_item SET status = $4, closed_at = now()
     WHERE kind = $1 AND record_type = $2 AND record_id = $3 AND status = 'open'`,
    [input.kind, input.recordType, input.recordId, input.status ?? "done"],
  );
  return result.rowCount !== 0;
}

interface DueRow {
  id: string;
  title: string;
  link: string;
  due_at: Date;
  reminder_days: number[];
  assignee_user_id: string | null;
  assignee_permission: string | null;
  escalate_at: Date | null;
  escalate_to_permission: string | null;
}

/** Active recipients: the assigned user, or every active user holding the permission (KER-REQ-175). */
async function recipients(client: pg.ClientBase, userId: string | null, permission: string | null): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT u.id FROM kernel.app_user u
     WHERE u.status = 'active' AND (
       u.id = $1::uuid OR ($1::uuid IS NULL AND EXISTS (
         SELECT 1 FROM kernel.user_role ur
         JOIN kernel.role_permission rp ON rp.tenant_id = ur.tenant_id AND rp.role_key = ur.role_key
         WHERE ur.user_id = u.id AND rp.permission = $2)))
     ORDER BY u.id`,
    [userId, permission],
  );
  return rows.map((r) => r.id);
}

export interface DueScanSummary {
  reminders: number;
  overdue: number;
  escalations: number;
}

/**
 * Creates the reminder, overdue and escalation notifications that are due for one tenant
 * (KER-REQ-172..177). Repeatable: dedupe keys make every notice unique per item, rule and date.
 */
export async function runDueScan(pool: pg.Pool, tenantId: string, options: { now?: Date } = {}): Promise<DueScanSummary> {
  const now = (options.now ?? new Date()).getTime();
  return withTenant(pool, { tenantId }, async (c) => {
    const summary: DueScanSummary = { reminders: 0, overdue: 0, escalations: 0 };
    const { rows } = await c.query<DueRow>(`SELECT * FROM kernel.due_item WHERE status = 'open' ORDER BY due_at, id`);
    for (const item of rows) {
      const due = item.due_at.getTime();
      const dueKey = item.due_at.toISOString();
      const to = await recipients(c, item.assignee_user_id, item.assignee_permission);
      if (now > due) {
        summary.overdue += await createNotifications(c, {
          userIds: to,
          kind: "due.overdue",
          title: `Overdue: ${item.title}`,
          link: item.link,
          dedupeKey: `${item.id}:overdue:${dueKey}`,
        });
      } else {
        const passed = item.reminder_days.filter((days) => due - days * DAY_MS <= now);
        if (passed.length > 0) {
          const days = Math.min(...passed);
          summary.reminders += await createNotifications(c, {
            userIds: to,
            kind: "due.reminder",
            title: `Reminder: ${item.title} (${days === 0 ? "due today" : `due in ${days} days`})`,
            link: item.link,
            dedupeKey: `${item.id}:reminder:${days}:${dueKey}`,
          });
        }
      }
      if (item.escalate_at !== null && now >= item.escalate_at.getTime()) {
        summary.escalations += await createNotifications(c, {
          userIds: await recipients(c, null, item.escalate_to_permission),
          kind: "due.escalation",
          title: `Escalation: ${item.title} is overdue`,
          link: item.link,
          dedupeKey: `${item.id}:escalation:${item.escalate_at.toISOString()}`,
        });
      }
    }
    return summary;
  });
}
