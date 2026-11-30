import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appendAuditEvent } from "../src/audit/append";
import { GENESIS_HASH, verifyAuditChain } from "../src/audit/verify";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool(20);

describe('@req("KER-REQ-025") audit event content', () => {
  it("records actor, action, record, before/after, reason and database time", async () => {
    const tenantId = await createTenant(admin);
    const userId = randomUUID();
    const before = new Date();
    const result = await withTenant(app, { tenantId, userId }, (c) =>
      appendAuditEvent(c, {
        action: "doc.revision.approve",
        recordType: "doc.revision",
        recordId: "r-1",
        recordVersion: 3,
        before: { status: "pending" },
        after: { status: "approved" },
        reason: "Approved for issue",
      }),
    );
    expect(result.seq).toBe(1);
    const { rows } = await admin.query(`SELECT * FROM kernel.audit_event WHERE tenant_id = $1`, [tenantId]);
    const e = rows[0];
    expect(e).toMatchObject({
      tenant_id: tenantId,
      seq: "1",
      actor_user_id: userId,
      action: "doc.revision.approve",
      record_type: "doc.revision",
      record_id: "r-1",
      record_version: 3,
      before: { status: "pending" },
      after: { status: "approved" },
      reason: "Approved for issue",
    });
    expect(e.occurred_at.getTime()).toBeGreaterThanOrEqual(before.getTime() - 5_000);
  });

  it("stores nulls for optional fields and no actor when no user is set", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) =>
      appendAuditEvent(c, { action: "x", recordType: "y", recordId: "z" }),
    );
    const { rows } = await admin.query(
      `SELECT actor_user_id, record_version, before, after, reason FROM kernel.audit_event WHERE tenant_id = $1`,
      [tenantId],
    );
    expect(rows[0]).toEqual({ actor_user_id: null, record_version: null, before: null, after: null, reason: null });
  });

  it("needs a tenant context", async () => {
    await expect(
      app.query(`SELECT * FROM kernel.audit_append('a', 'b', 'c', NULL, NULL, NULL, NULL)`),
    ).rejects.toThrow(/app\.tenant_id/);
  });
});

describe('@req("KER-REQ-020") append-only access for the runtime role', () => {
  it("has no INSERT, UPDATE or DELETE rights on the audit table", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => appendAuditEvent(c, { action: "a", recordType: "b", recordId: "c" }));
    for (const sql of [
      `INSERT INTO kernel.audit_event (tenant_id, seq, action, record_type, record_id, prev_hash, hash)
         VALUES ('${tenantId}', 99, 'a', 'b', 'c', '\\x00', '\\x00')`,
      `UPDATE kernel.audit_event SET reason = 'x'`,
      `DELETE FROM kernel.audit_event`,
      `UPDATE kernel.audit_chain_head SET last_seq = 0`,
    ]) {
      await expect(withTenant(app, { tenantId }, (c) => c.query(sql))).rejects.toThrow(/permission denied/);
    }
  });
});

describe('@req("KER-REQ-021") no role can change or remove audit events', () => {
  it("rejects UPDATE, DELETE and TRUNCATE even for the owner", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => appendAuditEvent(c, { action: "a", recordType: "b", recordId: "c" }));
    await expect(admin.query(`UPDATE kernel.audit_event SET reason = 'x' WHERE tenant_id = $1`, [tenantId])).rejects.toThrow(/append-only/);
    await expect(admin.query(`DELETE FROM kernel.audit_event WHERE tenant_id = $1`, [tenantId])).rejects.toThrow(/append-only/);
    await expect(admin.query(`TRUNCATE kernel.audit_event`)).rejects.toThrow(/append-only/);
  });
});

describe('@req("KER-REQ-022") gap-free sequence per tenant', () => {
  it("stays gap-free under concurrent appends and is independent per tenant", async () => {
    const [a, b] = [await createTenant(admin), await createTenant(admin)];
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        withTenant(app, { tenantId: i % 2 ? a : b }, (c) =>
          appendAuditEvent(c, { action: "concurrent", recordType: "t", recordId: String(i) }),
        ),
      ),
    );
    for (const t of [a, b]) {
      const { rows } = await admin.query<{ seq: string }>(
        `SELECT seq FROM kernel.audit_event WHERE tenant_id = $1 ORDER BY seq`,
        [t],
      );
      expect(rows.map((r) => Number(r.seq))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });
});

describe('@req("KER-REQ-023") hash chain', () => {
  it("chains each event to the previous one with SHA-256, starting from 32 zero bytes", async () => {
    const tenantId = await createTenant(admin);
    const results = [];
    for (const id of ["1", "2", "3"]) {
      results.push(
        await withTenant(app, { tenantId }, (c) => appendAuditEvent(c, { action: "chain", recordType: "t", recordId: id })),
      );
    }
    const { rows } = await admin.query<{ seq: string; prev_hash: Buffer; hash: Buffer; canonical: string }>(
      `SELECT seq, prev_hash, hash, kernel.audit_canonical(tenant_id, seq, occurred_at, actor_user_id, action,
              record_type, record_id, record_version, before, after, reason) AS canonical
       FROM kernel.audit_event WHERE tenant_id = $1 ORDER BY seq`,
      [tenantId],
    );
    let prev = GENESIS_HASH;
    for (const [i, r] of rows.entries()) {
      expect(r.prev_hash.equals(prev)).toBe(true);
      const expected = createHash("sha256").update(Buffer.concat([prev, Buffer.from(r.canonical, "utf8")])).digest();
      expect(r.hash.equals(expected)).toBe(true);
      expect(results[i]!.hash).toBe(expected.toString("hex"));
      prev = expected;
    }
  });
});

describe('@req("KER-REQ-024") chain verification', () => {
  async function tenantWithEvents(n: number): Promise<string> {
    const tenantId = await createTenant(admin);
    for (let i = 1; i <= n; i++) {
      await withTenant(app, { tenantId }, (c) => appendAuditEvent(c, { action: "v", recordType: "t", recordId: String(i) }));
    }
    return tenantId;
  }

  /** Simulates tampering by someone with database owner rights (trigger disabled on purpose). */
  async function tamper(sql: string, params: unknown[]): Promise<void> {
    const c = await admin.connect();
    try {
      await c.query("BEGIN");
      await c.query("ALTER TABLE kernel.audit_event DISABLE TRIGGER audit_event_append_only");
      await c.query(sql, params);
      await c.query("ALTER TABLE kernel.audit_event ENABLE TRIGGER audit_event_append_only");
      await c.query("COMMIT");
    } finally {
      c.release();
    }
  }

  it("reports OK with an empty chain", async () => {
    const tenantId = await createTenant(admin);
    expect(await withTenant(app, { tenantId }, verifyAuditChain)).toEqual({
      ok: true,
      headSeq: 0,
      headHash: GENESIS_HASH.toString("hex"),
    });
  });

  it("reports OK with the head sequence and hash of an intact chain", async () => {
    const tenantId = await tenantWithEvents(3);
    const { rows } = await admin.query<{ hash: Buffer }>(
      `SELECT hash FROM kernel.audit_event WHERE tenant_id = $1 AND seq = 3`,
      [tenantId],
    );
    expect(await withTenant(app, { tenantId }, verifyAuditChain)).toEqual({
      ok: true,
      headSeq: 3,
      headHash: rows[0]!.hash.toString("hex"),
    });
  });

  it("finds an event whose content was changed", async () => {
    const tenantId = await tenantWithEvents(3);
    await tamper(`UPDATE kernel.audit_event SET reason = 'edited' WHERE tenant_id = $1 AND seq = 2`, [tenantId]);
    expect(await withTenant(app, { tenantId }, verifyAuditChain)).toEqual({ ok: false, brokenAtSeq: 2 });
  });

  it("finds a broken link to the previous event", async () => {
    const tenantId = await tenantWithEvents(3);
    await tamper(`UPDATE kernel.audit_event SET prev_hash = '\\x01' WHERE tenant_id = $1 AND seq = 3`, [tenantId]);
    expect(await withTenant(app, { tenantId }, verifyAuditChain)).toEqual({ ok: false, brokenAtSeq: 3 });
  });

  it("finds removed events at the end of the chain", async () => {
    const tenantId = await tenantWithEvents(3);
    await tamper(`DELETE FROM kernel.audit_event WHERE tenant_id = $1 AND seq = 3`, [tenantId]);
    expect(await withTenant(app, { tenantId }, verifyAuditChain)).toEqual({ ok: false, brokenAtSeq: 3 });
  });

  it("finds a removed event (gap in the sequence)", async () => {
    const tenantId = await tenantWithEvents(3);
    await tamper(`DELETE FROM kernel.audit_event WHERE tenant_id = $1 AND seq = 2`, [tenantId]);
    expect(await withTenant(app, { tenantId }, verifyAuditChain)).toEqual({ ok: false, brokenAtSeq: 2 });
  });
});
