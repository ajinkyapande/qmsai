import { randomUUID } from "node:crypto";
import type pg from "pg";
import { z } from "zod";

const EventInput = z.object({
  type: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/, "invalid event type: use <plugin>.<entity>.<verb>"),
  version: z.number().int().min(1, "event version must be 1 or higher"),
  payload: z.unknown(),
  correlationId: z.uuid().optional(),
  causationId: z.uuid().optional(),
});

export interface PublishEventInput {
  type: string;
  version: number;
  payload: unknown;
  correlationId?: string;
  causationId?: string;
}

/**
 * Writes a domain event to the outbox in the caller's transaction (KER-REQ-120, 121).
 * The actor comes from the transaction context. Returns the event id.
 */
export async function publishEvent(client: pg.ClientBase, input: PublishEventInput): Promise<string> {
  const event = EventInput.parse(input);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO kernel.outbox (tenant_id, type, version, payload, actor_user_id, correlation_id, causation_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, NULLIF(current_setting('app.user_id', true), '')::uuid, $4, $5)
     RETURNING id`,
    [
      event.type,
      event.version,
      JSON.stringify(event.payload),
      event.correlationId ?? randomUUID(),
      event.causationId ?? null,
    ],
  );
  return (rows as [{ id: string }])[0].id;
}
