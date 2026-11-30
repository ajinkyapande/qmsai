import { createHash } from "node:crypto";
import type pg from "pg";

/** The first event of every tenant chains from 32 zero bytes. */
export const GENESIS_HASH = Buffer.alloc(32);

export type ChainVerification =
  | { ok: true; headSeq: number; headHash: string }
  | { ok: false; brokenAtSeq: number };

/**
 * Recomputes the current tenant's audit chain (KER-REQ-024). Detects changed content, broken links,
 * gaps, and events removed from the end (compared with the stored chain head).
 * Must run inside `withTenant`.
 */
export async function verifyAuditChain(client: pg.ClientBase): Promise<ChainVerification> {
  const { rows } = await client.query<{ seq: string; prev_hash: Buffer; hash: Buffer; canonical: string }>(
    `SELECT seq, prev_hash, hash,
            kernel.audit_canonical(tenant_id, seq, occurred_at, actor_user_id, action, record_type, record_id,
                                   record_version, before, after, reason) AS canonical
     FROM kernel.audit_event ORDER BY seq`,
  );
  let prev: Buffer = GENESIS_HASH;
  let expectedSeq = 1;
  for (const row of rows) {
    if (Number(row.seq) !== expectedSeq || !row.prev_hash.equals(prev)) {
      return { ok: false, brokenAtSeq: expectedSeq };
    }
    const recomputed = createHash("sha256")
      .update(Buffer.concat([prev, Buffer.from(row.canonical, "utf8")]))
      .digest();
    if (!recomputed.equals(row.hash)) {
      return { ok: false, brokenAtSeq: expectedSeq };
    }
    prev = row.hash;
    expectedSeq += 1;
  }
  const head = await client.query<{ last_seq: string }>(`SELECT last_seq FROM kernel.audit_chain_head`);
  if (Number(head.rows[0]?.last_seq ?? 0) !== expectedSeq - 1) {
    return { ok: false, brokenAtSeq: expectedSeq };
  }
  return { ok: true, headSeq: expectedSeq - 1, headHash: prev.toString("hex") };
}
