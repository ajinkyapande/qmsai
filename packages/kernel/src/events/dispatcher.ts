import type pg from "pg";
import { withTenant } from "../tenancy/with-tenant";

export interface DomainEvent {
  id: string;
  tenantId: string;
  type: string;
  version: number;
  payload: unknown;
  occurredAt: Date;
  actorUserId: string | null;
  correlationId: string;
  causationId: string | null;
}

export interface Subscriber {
  /** Stable name; delivery state is kept per subscriber name. */
  name: string;
  types: string[];
  handle(client: pg.PoolClient, event: DomainEvent): Promise<void>;
}

export interface DispatchSummary {
  delivered: number;
  failed: number;
  dead: number;
}

interface OutboxRow {
  id: string;
  tenant_id: string;
  type: string;
  version: number;
  payload: unknown;
  occurred_at: Date;
  actor_user_id: string | null;
  correlation_id: string;
  causation_id: string | null;
  attempts: number;
}

const toEvent = (r: OutboxRow): DomainEvent => ({
  id: r.id,
  tenantId: r.tenant_id,
  type: r.type,
  version: r.version,
  payload: r.payload,
  occurredAt: r.occurred_at,
  actorUserId: r.actor_user_id,
  correlationId: r.correlation_id,
  causationId: r.causation_id,
});

/**
 * Delivers one tenant's pending events to the given subscribers (KER-REQ-122..124).
 * Each delivery runs the subscriber and records the delivery in one transaction, guarded by an
 * advisory lock, so concurrent or repeated runs deliver an event to a subscriber at most once.
 * Failures are retried on later runs until `maxAttempts`, then marked dead.
 */
export async function dispatchEvents(
  pool: pg.Pool,
  tenantId: string,
  subscribers: Subscriber[],
  options: { maxAttempts?: number } = {},
): Promise<DispatchSummary> {
  const maxAttempts = options.maxAttempts ?? 5;
  const summary: DispatchSummary = { delivered: 0, failed: 0, dead: 0 };

  for (const subscriber of subscribers) {
    const pending = await withTenant(pool, { tenantId }, (c) =>
      c.query<OutboxRow>(
        `SELECT o.*, coalesce(d.attempts, 0) AS attempts
         FROM kernel.outbox o
         LEFT JOIN kernel.event_delivery d ON d.event_id = o.id AND d.subscriber = $1
         WHERE o.type = ANY($2) AND (d.status IS NULL OR d.status = 'failed')
         ORDER BY o.position`,
        [subscriber.name, subscriber.types],
      ),
    );

    for (const row of pending.rows) {
      const attempts = row.attempts + 1;
      try {
        const handled = await withTenant(pool, { tenantId }, async (c) => {
          await c.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))`, [subscriber.name, row.id]);
          const done = await c.query(
            `SELECT 1 FROM kernel.event_delivery WHERE event_id = $1 AND subscriber = $2 AND status <> 'failed'`,
            [row.id, subscriber.name],
          );
          if (done.rowCount !== 0) return false; // another run delivered it meanwhile
          await subscriber.handle(c, toEvent(row));
          await recordDelivery(c, row.id, subscriber.name, "delivered", attempts, null);
          return true;
        });
        if (handled) summary.delivered += 1;
      } catch (error) {
        const status = attempts >= maxAttempts ? "dead" : "failed";
        await withTenant(pool, { tenantId }, (c) =>
          recordDelivery(c, row.id, subscriber.name, status, attempts, (error as Error).message),
        );
        summary[status] += 1;
      }
    }
  }
  return summary;
}

async function recordDelivery(
  client: pg.ClientBase,
  eventId: string,
  subscriber: string,
  status: "delivered" | "failed" | "dead",
  attempts: number,
  lastError: string | null,
): Promise<void> {
  await client.query(
    `INSERT INTO kernel.event_delivery (tenant_id, event_id, subscriber, status, attempts, last_error)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)
     ON CONFLICT (event_id, subscriber) DO UPDATE
       SET status = EXCLUDED.status, attempts = EXCLUDED.attempts, last_error = EXCLUDED.last_error, updated_at = now()`,
    [eventId, subscriber, status, attempts, lastError],
  );
}
