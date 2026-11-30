import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, inject } from "vitest";

/** Pools opened through these helpers are closed automatically after each test file. */
const pools: pg.Pool[] = [];
afterAll(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end()));
});

export function adminPool(): pg.Pool {
  const p = new pg.Pool({ connectionString: inject("adminUrl") });
  pools.push(p);
  return p;
}

export function appPool(max = 10): pg.Pool {
  const p = new pg.Pool({ connectionString: inject("appUrl"), max });
  pools.push(p);
  return p;
}

/** Creates a tenant directly as admin (tenant provisioning is a platform task, not tested here). */
export async function createTenant(admin: pg.Pool, name = `tenant-${randomUUID()}`): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `INSERT INTO platform.tenant (name) VALUES ($1) RETURNING id`,
    [name],
  );
  return rows[0]!.id;
}
