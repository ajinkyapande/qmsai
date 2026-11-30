import type pg from "pg";
import { withTenant } from "../tenancy/with-tenant";

/** What leaves the system: title and link only, never record content (KER-REQ-176). */
export interface OutgoingNotification {
  email: string;
  title: string;
  link: string;
}

/** Port for e-mail/SMS providers. */
export interface Notifier {
  send(message: OutgoingNotification): Promise<void>;
}

export interface InboxItem {
  id: string;
  kind: string;
  title: string;
  link: string;
  createdAt: Date;
  readAt: Date | null;
}

/**
 * Adds a notification to each user's inbox, at most once per user and dedupe key.
 * Returns how many were newly created. Must run inside withTenant.
 */
export async function createNotifications(
  client: pg.ClientBase,
  input: { userIds: string[]; kind: string; title: string; link: string; dedupeKey: string },
): Promise<number> {
  const result = await client.query(
    `INSERT INTO kernel.notification (tenant_id, user_id, kind, title, link, dedupe_key)
     SELECT kernel.current_tenant_id(), unnest($1::uuid[]), $2, $3, $4, $5
     ON CONFLICT (tenant_id, user_id, dedupe_key) DO NOTHING`,
    [input.userIds, input.kind, input.title, input.link, input.dedupeKey],
  );
  return result.rowCount as number;
}

/** A user's in-app inbox, newest first. */
export async function listInbox(client: pg.ClientBase, userId: string): Promise<InboxItem[]> {
  const { rows } = await client.query<{ id: string; kind: string; title: string; link: string; created_at: Date; read_at: Date | null }>(
    `SELECT id, kind, title, link, created_at, read_at FROM kernel.notification
     WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, link: r.link, createdAt: r.created_at, readAt: r.read_at }));
}

/**
 * Sends one tenant's undelivered notifications through the Notifier (KER-REQ-176). Each result is
 * recorded in its own transaction; a failure is retried on later runs until `maxAttempts`.
 */
export async function deliverNotifications(
  pool: pg.Pool,
  tenantId: string,
  notifier: Notifier,
  options: { maxAttempts?: number } = {},
): Promise<{ sent: number; failed: number }> {
  const maxAttempts = options.maxAttempts ?? 3;
  const pending = await withTenant(pool, { tenantId }, (c) =>
    c.query<{ id: string; email: string; title: string; link: string }>(
      `SELECT n.id, u.email, n.title, n.link
       FROM kernel.notification n JOIN kernel.app_user u ON u.tenant_id = n.tenant_id AND u.id = n.user_id
       WHERE n.delivery_status <> 'sent' AND n.delivery_attempts < $1
       ORDER BY n.created_at, n.id`,
      [maxAttempts],
    ),
  );
  const summary = { sent: 0, failed: 0 };
  for (const n of pending.rows) {
    try {
      await notifier.send({ email: n.email, title: n.title, link: n.link });
      await withTenant(pool, { tenantId }, (c) =>
        c.query(
          `UPDATE kernel.notification SET delivery_status = 'sent', delivery_attempts = delivery_attempts + 1,
                  last_error = NULL, sent_at = now() WHERE id = $1`,
          [n.id],
        ),
      );
      summary.sent += 1;
    } catch (error) {
      await withTenant(pool, { tenantId }, (c) =>
        c.query(
          `UPDATE kernel.notification SET delivery_status = 'failed', delivery_attempts = delivery_attempts + 1,
                  last_error = $2 WHERE id = $1`,
          [n.id, (error as Error).message],
        ),
      );
      summary.failed += 1;
    }
  }
  return summary;
}
