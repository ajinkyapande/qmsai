import type pg from "pg";

export interface AuditEventInput {
  action: string;
  recordType: string;
  recordId: string;
  recordVersion?: number;
  before?: unknown;
  after?: unknown;
  reason?: string;
}

const toJson = (value: unknown): string | null => (value === undefined ? null : JSON.stringify(value));

/**
 * Appends one audit event for the current tenant through `kernel.audit_append` (KER-REQ-020..025).
 * Must run inside `withTenant`; tenant and actor are taken from the transaction context.
 */
export async function appendAuditEvent(
  client: pg.ClientBase,
  event: AuditEventInput,
): Promise<{ seq: number; hash: string }> {
  // kernel.audit_append always returns exactly one row.
  const { rows } = await client.query<{ seq: string; hash: Buffer }>(
    `SELECT seq, hash FROM kernel.audit_append($1, $2, $3, $4, $5, $6, $7)`,
    [
      event.action,
      event.recordType,
      event.recordId,
      event.recordVersion ?? null,
      toJson(event.before),
      toJson(event.after),
      event.reason ?? null,
    ],
  );
  const [row] = rows as [{ seq: string; hash: Buffer }];
  return { seq: Number(row.seq), hash: row.hash.toString("hex") };
}
