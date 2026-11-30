import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appendAuditEvent } from "../src/audit/append";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool(1); // one connection, so reuse of the same session is observable

describe('@req("KER-REQ-012") withTenant', () => {
  it("sets the tenant and user for the transaction only", async () => {
    const tenantId = await createTenant(admin);
    const userId = randomUUID();
    const seen = await withTenant(app, { tenantId, userId }, async (c) => {
      const { rows } = await c.query<{ t: string; u: string }>(
        `SELECT current_setting('app.tenant_id') AS t, current_setting('app.user_id') AS u`,
      );
      return rows[0];
    });
    expect(seen).toEqual({ t: tenantId, u: userId });

    // Same pooled session afterwards: the settings are gone (SET LOCAL semantics).
    const { rows } = await app.query<{ t: string | null }>(
      `SELECT NULLIF(current_setting('app.tenant_id', true), '') AS t`,
    );
    expect(rows[0]!.t).toBeNull();
  });

  it("leaves the user unset when no user id is given", async () => {
    const tenantId = await createTenant(admin);
    const user = await withTenant(app, { tenantId }, async (c) => {
      const { rows } = await c.query<{ u: string | null }>(
        `SELECT NULLIF(current_setting('app.user_id', true), '') AS u`,
      );
      return rows[0]!.u;
    });
    expect(user).toBeNull();
  });

  it("rejects ids that are not UUIDs before touching the database", async () => {
    await expect(withTenant(app, { tenantId: "rgi" }, async () => 1)).rejects.toThrow(/tenantId/);
    await expect(
      withTenant(app, { tenantId: randomUUID(), userId: "x" }, async () => 1),
    ).rejects.toThrow(/userId/);
  });

  it("commits on success", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) =>
      appendAuditEvent(c, { action: "test.commit", recordType: "test", recordId: "1" }),
    );
    const { rows } = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1`, [tenantId]);
    expect(rows).toHaveLength(1);
  });

  it("rolls back and rethrows on error", async () => {
    const tenantId = await createTenant(admin);
    await expect(
      withTenant(app, { tenantId }, async (c) => {
        await appendAuditEvent(c, { action: "test.rollback", recordType: "test", recordId: "1" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const { rows } = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1`, [tenantId]);
    expect(rows).toHaveLength(0);
  });
});
