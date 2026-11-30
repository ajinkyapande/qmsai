import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { dispatchEvents, type DomainEvent, type Subscriber } from "../src/events/dispatcher";
import { publishEvent } from "../src/events/outbox";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

function recorder(name: string, types: string[]): Subscriber & { seen: DomainEvent[] } {
  const seen: DomainEvent[] = [];
  return { name, types, seen, handle: async (_c, e) => void seen.push(e) };
}

describe('@req("KER-REQ-120") events commit with the state change', () => {
  it("leaves no event when the transaction rolls back", async () => {
    const tenantId = await createTenant(admin);
    await expect(
      withTenant(app, { tenantId }, async (c) => {
        await publishEvent(c, { type: "doc.revision.effective", version: 1, payload: { id: "r1" } });
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    const { rows } = await admin.query(`SELECT 1 FROM kernel.outbox WHERE tenant_id = $1`, [tenantId]);
    expect(rows).toHaveLength(0);
  });
});

describe('@req("KER-REQ-121") event envelope', () => {
  it("stores type, version, payload, actor, correlation and causation ids", async () => {
    const tenantId = await createTenant(admin);
    const userId = randomUUID();
    const correlationId = randomUUID();
    const causationId = randomUUID();
    const id = await withTenant(app, { tenantId, userId }, (c) =>
      publishEvent(c, { type: "doc.revision.effective", version: 2, payload: { a: 1 }, correlationId, causationId }),
    );
    const { rows } = await admin.query(`SELECT * FROM kernel.outbox WHERE id = $1`, [id]);
    expect(rows[0]).toMatchObject({
      tenant_id: tenantId,
      type: "doc.revision.effective",
      version: 2,
      payload: { a: 1 },
      actor_user_id: userId,
      correlation_id: correlationId,
      causation_id: causationId,
    });
  });

  it("generates a correlation id when none is given and has no actor without a user", async () => {
    const tenantId = await createTenant(admin);
    const id = await withTenant(app, { tenantId }, (c) =>
      publishEvent(c, { type: "kernel.user.role_changed", version: 1, payload: {} }),
    );
    const { rows } = await admin.query(`SELECT actor_user_id, correlation_id, causation_id FROM kernel.outbox WHERE id = $1`, [id]);
    expect(rows[0]!.actor_user_id).toBeNull();
    expect(rows[0]!.causation_id).toBeNull();
    expect(rows[0]!.correlation_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects malformed types and versions below 1", async () => {
    const tenantId = await createTenant(admin);
    for (const bad of [
      { type: "DocRevisionEffective", version: 1 },
      { type: "doc.revision", version: 1 },
      { type: "doc.revision.effective", version: 0 },
    ]) {
      await expect(
        withTenant(app, { tenantId }, (c) => publishEvent(c, { ...bad, payload: {} })),
      ).rejects.toThrow(/event type|version/);
    }
  });
});

describe('@req("KER-REQ-122") at-most-once successful delivery per subscriber', () => {
  it("delivers each matching event once, in order, and nothing on a second run", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, async (c) => {
      await publishEvent(c, { type: "doc.revision.effective", version: 1, payload: { n: 1 } });
      await publishEvent(c, { type: "sup.lot.released", version: 1, payload: { n: 2 } });
      await publishEvent(c, { type: "doc.revision.effective", version: 1, payload: { n: 3 } });
    });
    const peo = recorder("peo.assign-training", ["doc.revision.effective"]);
    const mgt = recorder("mgt.kpi", ["doc.revision.effective", "sup.lot.released"]);

    expect(await dispatchEvents(app, tenantId, [peo, mgt])).toEqual({ delivered: 5, failed: 0, dead: 0 });
    expect(peo.seen.map((e) => e.payload)).toEqual([{ n: 1 }, { n: 3 }]);
    expect(mgt.seen.map((e) => e.payload)).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(peo.seen[0]).toMatchObject({ tenantId, type: "doc.revision.effective", version: 1, causationId: null });

    expect(await dispatchEvents(app, tenantId, [peo, mgt])).toEqual({ delivered: 0, failed: 0, dead: 0 });
    expect(peo.seen).toHaveLength(2);
  });

  it("delivers once even when two dispatcher runs overlap", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => publishEvent(c, { type: "doc.revision.effective", version: 1, payload: {} }));
    let calls = 0;
    let second: Promise<{ delivered: number; failed: number; dead: number }> | undefined;
    const sub: Subscriber = {
      name: "overlap",
      types: ["doc.revision.effective"],
      handle: async () => {
        calls += 1;
        // While this delivery is still open, start a second run and wait until the database shows it
        // blocked on this event's delivery lock. No timing assumptions.
        second = dispatchEvents(app, tenantId, [sub]);
        for (;;) {
          const { rows } = await admin.query(`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`);
          if (rows[0].n > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      },
    };
    const first = await dispatchEvents(app, tenantId, [sub]);
    const other = await (second as Promise<{ delivered: number; failed: number; dead: number }>);
    expect(calls).toBe(1);
    expect([first, other]).toEqual([
      { delivered: 1, failed: 0, dead: 0 },
      { delivered: 0, failed: 0, dead: 0 },
    ]);
  });

  it("commits the subscriber's work together with its delivery record", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => publishEvent(c, { type: "doc.revision.effective", version: 1, payload: {} }));
    const writer: Subscriber = {
      name: "audit-writer",
      types: ["doc.revision.effective"],
      handle: async (c, e) => {
        await c.query(`SELECT * FROM kernel.audit_append('test.handled', 'event', $1, NULL, NULL, NULL, NULL)`, [e.id]);
      },
    };
    await dispatchEvents(app, tenantId, [writer]);
    const { rows } = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1`, [tenantId]);
    expect(rows).toEqual([{ action: "test.handled" }]);
  });
});

describe('@req("KER-REQ-123") retries and dead-letter', () => {
  it("retries a failing subscriber, keeps the last error, and stops after the maximum attempts", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => publishEvent(c, { type: "doc.revision.effective", version: 1, payload: {} }));
    let calls = 0;
    const flaky: Subscriber = {
      name: "flaky",
      types: ["doc.revision.effective"],
      handle: async (c) => {
        calls += 1;
        // Work done before the failure must be rolled back.
        await c.query(`SELECT * FROM kernel.audit_append('test.partial', 'event', 'x', NULL, NULL, NULL, NULL)`);
        throw new Error(`failure ${calls}`);
      },
    };
    expect(await dispatchEvents(app, tenantId, [flaky], { maxAttempts: 2 })).toEqual({ delivered: 0, failed: 1, dead: 0 });
    expect(await dispatchEvents(app, tenantId, [flaky], { maxAttempts: 2 })).toEqual({ delivered: 0, failed: 0, dead: 1 });
    expect(await dispatchEvents(app, tenantId, [flaky], { maxAttempts: 2 })).toEqual({ delivered: 0, failed: 0, dead: 0 });
    expect(calls).toBe(2);
    const { rows } = await admin.query(
      `SELECT status, attempts, last_error FROM kernel.event_delivery WHERE tenant_id = $1`,
      [tenantId],
    );
    expect(rows).toEqual([{ status: "dead", attempts: 2, last_error: "failure 2" }]);
    const partial = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1`, [tenantId]);
    expect(partial.rows).toHaveLength(0);
  });

  it("delivers on a later run after an earlier failure (default maximum attempts)", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => publishEvent(c, { type: "doc.revision.effective", version: 1, payload: {} }));
    let fail = true;
    const sub: Subscriber = {
      name: "recovers",
      types: ["doc.revision.effective"],
      handle: async () => {
        if (fail) throw new Error("temporary");
      },
    };
    expect(await dispatchEvents(app, tenantId, [sub])).toEqual({ delivered: 0, failed: 1, dead: 0 });
    fail = false;
    expect(await dispatchEvents(app, tenantId, [sub])).toEqual({ delivered: 1, failed: 0, dead: 0 });
    const { rows } = await admin.query(`SELECT status, attempts FROM kernel.event_delivery WHERE tenant_id = $1`, [tenantId]);
    expect(rows).toEqual([{ status: "delivered", attempts: 2 }]);
  });
});

describe('@req("KER-REQ-124") dispatch is per tenant', () => {
  it("never delivers another tenant's events", async () => {
    const [a, b] = [await createTenant(admin), await createTenant(admin)];
    for (const tenantId of [a, b]) {
      await withTenant(app, { tenantId }, (c) => publishEvent(c, { type: "doc.revision.effective", version: 1, payload: { tenantId } }));
    }
    const sub = recorder("s", ["doc.revision.effective"]);
    await dispatchEvents(app, a, [sub]);
    expect(sub.seen.map((e) => e.payload)).toEqual([{ tenantId: a }]);
  });
});
