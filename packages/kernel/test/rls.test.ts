import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendAuditEvent } from "../src/audit/append";
import { findTenancyViolations } from "../src/tenancy/schema-guard";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

/** Schemas that hold tenant-owned tables. Plugins add theirs to this list in their own tests. */
const TENANT_SCHEMAS = ["kernel"];

describe('@req("KER-REQ-010") schema guard', () => {
  it("finds no tenant table without tenant_id, forced RLS and a policy", async () => {
    const client = await admin.connect();
    try {
      expect(await findTenancyViolations(client, TENANT_SCHEMAS)).toEqual([]);
    } finally {
      client.release();
    }
  });

  it("reports each problem of a non-compliant table", async () => {
    await admin.query(`CREATE SCHEMA guard_probe`);
    try {
      await admin.query(`CREATE TABLE guard_probe.no_tenant (id int)`);
      await admin.query(`CREATE TABLE guard_probe.nullable_tenant (tenant_id uuid)`);
      await admin.query(`CREATE TABLE guard_probe.rls_not_forced (tenant_id uuid NOT NULL)`);
      await admin.query(`ALTER TABLE guard_probe.rls_not_forced ENABLE ROW LEVEL SECURITY`);
      await admin.query(`CREATE TABLE guard_probe.ok (tenant_id uuid NOT NULL)`);
      await admin.query(`SELECT kernel.enable_tenant_rls('guard_probe.ok')`);
      const client = await admin.connect();
      try {
        expect(await findTenancyViolations(client, ["guard_probe"])).toEqual([
          { table: "guard_probe.no_tenant", problems: ["missing tenant_id", "RLS not enabled", "RLS not forced", "no policy"] },
          { table: "guard_probe.nullable_tenant", problems: ["tenant_id is nullable", "RLS not enabled", "RLS not forced", "no policy"] },
          { table: "guard_probe.rls_not_forced", problems: ["RLS not forced", "no policy"] },
        ]);
      } finally {
        client.release();
      }
    } finally {
      await admin.query(`DROP SCHEMA guard_probe CASCADE`);
    }
  });
});

describe('@req("KER-REQ-011") runtime role', () => {
  it("cannot bypass RLS, is not superuser and owns no tables", async () => {
    const { rows } = await app.query<{ bypass: boolean; superuser: boolean; owned: number }>(`
      SELECT r.rolbypassrls AS bypass, r.rolsuper AS superuser,
             (SELECT count(*)::int FROM pg_class c WHERE pg_has_role(current_user, c.relowner, 'MEMBER')
                AND c.relnamespace IN ('kernel'::regnamespace, 'platform'::regnamespace)) AS owned
      FROM pg_roles r WHERE r.rolname = current_user`);
    expect(rows[0]).toEqual({ bypass: false, superuser: false, owned: 0 });
  });

  it("cannot run DDL in kernel or platform schemas", async () => {
    await expect(app.query(`CREATE TABLE kernel.intruder (id int)`)).rejects.toThrow(/permission denied/);
    await expect(app.query(`DROP TABLE kernel.audit_event`)).rejects.toThrow(/must be owner|permission denied/);
  });
});

describe('@req("KER-REQ-013") fail closed without tenant context', () => {
  it("refuses to query tenant tables when no tenant is set", async () => {
    // Make sure the table has rows: RLS only evaluates the policy when there is a row to check.
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) => appendAuditEvent(c, { action: "a", recordType: "b", recordId: "c" }));
    await expect(app.query(`SELECT * FROM kernel.audit_event`)).rejects.toThrow(/app\.tenant_id/);
    await expect(app.query(`SELECT * FROM kernel.audit_chain_head`)).rejects.toThrow(/app\.tenant_id/);
  });
});

describe('@req("KER-REQ-014") tenant isolation', () => {
  let tenantA = "";
  let tenantB = "";

  beforeAll(async () => {
    tenantA = await createTenant(admin);
    tenantB = await createTenant(admin);
    // A table built with the same helper plugins use, to prove write isolation of the pattern.
    await admin.query(`CREATE SCHEMA iso_probe`);
    await admin.query(`CREATE TABLE iso_probe.widget (tenant_id uuid NOT NULL, name text NOT NULL)`);
    await admin.query(`SELECT kernel.enable_tenant_rls('iso_probe.widget')`);
    await admin.query(`GRANT USAGE ON SCHEMA iso_probe TO qms_app_role`);
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON iso_probe.widget TO qms_app_role`);
    await admin.query(`INSERT INTO iso_probe.widget VALUES ($1, 'a'), ($2, 'b')`, [tenantA, tenantB]);
    for (const tenantId of [tenantA, tenantB]) {
      await withTenant(app, { tenantId }, (c) =>
        appendAuditEvent(c, { action: "test.iso", recordType: "test", recordId: tenantId }),
      );
    }
  });

  afterAll(async () => {
    await admin.query(`DROP SCHEMA iso_probe CASCADE`);
  });

  it("reads only its own audit events, even when asking for another tenant", async () => {
    const rows = await withTenant(app, { tenantId: tenantA }, async (c) => {
      const all = await c.query<{ tenant_id: string }>(`SELECT tenant_id FROM kernel.audit_event`);
      const other = await c.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1`, [tenantB]);
      return { all: all.rows, other: other.rows };
    });
    expect(rows.all.map((r) => r.tenant_id)).toEqual([tenantA]);
    expect(rows.other).toEqual([]);
  });

  it("cannot insert, update or delete another tenant's rows", async () => {
    await withTenant(app, { tenantId: tenantA }, async (c) => {
      await expect(
        c.query(`INSERT INTO iso_probe.widget VALUES ($1, 'x')`, [tenantB]),
      ).rejects.toThrow(/row-level security/);
    });
    const changed = await withTenant(app, { tenantId: tenantA }, async (c) => {
      const u = await c.query(`UPDATE iso_probe.widget SET name = 'hacked' WHERE tenant_id = $1`, [tenantB]);
      const d = await c.query(`DELETE FROM iso_probe.widget WHERE tenant_id = $1`, [tenantB]);
      return [u.rowCount, d.rowCount];
    });
    expect(changed).toEqual([0, 0]);
    const { rows } = await admin.query(`SELECT name FROM iso_probe.widget WHERE tenant_id = $1`, [tenantB]);
    expect(rows).toEqual([{ name: "b" }]);
  });

  it("can write its own rows", async () => {
    await withTenant(app, { tenantId: tenantA }, (c) =>
      c.query(`INSERT INTO iso_probe.widget VALUES ($1, 'a2')`, [tenantA]),
    );
    const { rows } = await admin.query(`SELECT count(*)::int AS n FROM iso_probe.widget WHERE tenant_id = $1`, [tenantA]);
    expect(rows[0]).toEqual({ n: 2 });
  });
});
