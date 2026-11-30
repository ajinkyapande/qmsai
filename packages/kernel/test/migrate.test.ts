import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inject } from "vitest";
import { runMigrations } from "../src/migrate/runner";

const SCRATCH_DB = "qms_migrate_test";
let server: pg.Client;
let pool: pg.Pool;
let dir: string;

function scratchUrl(): string {
  const u = new URL(inject("serverAdminUrl"));
  u.pathname = `/${SCRATCH_DB}`;
  return u.toString();
}

beforeAll(async () => {
  server = new pg.Client({ connectionString: inject("serverAdminUrl") });
  await server.connect();
});

afterAll(async () => {
  await pool?.end();
  await server.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB}`);
  await server.end();
});

beforeEach(async () => {
  await pool?.end();
  await server.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB}`);
  await server.query(`CREATE DATABASE ${SCRATCH_DB}`);
  pool = new pg.Pool({ connectionString: scratchUrl() });
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = mkdtempSync(join(tmpdir(), "qms-migrations-"));
});

describe('@req("KER-REQ-030") SQL migrations', () => {
  it("applies files in name order, once, and records their checksums", async () => {
    writeFileSync(join(dir, "0002_b.sql"), "INSERT INTO t VALUES (2);");
    writeFileSync(join(dir, "0001_a.sql"), "CREATE TABLE t (v int); INSERT INTO t VALUES (1);");
    writeFileSync(join(dir, "README.md"), "not a migration");

    expect(await runMigrations(pool, dir)).toEqual(["0001_a.sql", "0002_b.sql"]);
    expect(await runMigrations(pool, dir)).toEqual([]);

    const t = await pool.query(`SELECT v FROM t ORDER BY v`);
    expect(t.rows).toEqual([{ v: 1 }, { v: 2 }]);
    const m = await pool.query(`SELECT name, length(checksum) AS len FROM platform.schema_migration ORDER BY name`);
    expect(m.rows).toEqual([
      { name: "0001_a.sql", len: 64 },
      { name: "0002_b.sql", len: 64 },
    ]);
  });

  it("rolls back a failing migration and keeps the ones before it", async () => {
    writeFileSync(join(dir, "0001_a.sql"), "CREATE TABLE t (v int);");
    writeFileSync(join(dir, "0002_bad.sql"), "INSERT INTO t VALUES (1); SELECT * FROM missing_table;");
    await expect(runMigrations(pool, dir)).rejects.toThrow(/0002_bad\.sql/);
    const t = await pool.query(`SELECT count(*)::int AS n FROM t`);
    expect(t.rows[0]).toEqual({ n: 0 });
    const m = await pool.query(`SELECT name FROM platform.schema_migration`);
    expect(m.rows).toEqual([{ name: "0001_a.sql" }]);
  });
});

describe('@req("KER-REQ-031") changed migrations are refused', () => {
  it("stops when an applied file's checksum differs", async () => {
    writeFileSync(join(dir, "0001_a.sql"), "CREATE TABLE t (v int);");
    await runMigrations(pool, dir);
    writeFileSync(join(dir, "0001_a.sql"), "CREATE TABLE t (v bigint);");
    writeFileSync(join(dir, "0002_b.sql"), "INSERT INTO t VALUES (1);");
    await expect(runMigrations(pool, dir)).rejects.toThrow(/0001_a\.sql.*changed/);
    const m = await pool.query(`SELECT name FROM platform.schema_migration`);
    expect(m.rows).toEqual([{ name: "0001_a.sql" }]);
  });
});

describe('@req("KER-REQ-030") migration command', () => {
  it("applies the kernel migrations to the configured database and logs each one", async () => {
    const { main } = await import("../src/migrate/cli");
    const logged: string[] = [];
    const applied = await main({ MIGRATION_DATABASE_URL: scratchUrl() }, (m) => logged.push(m));
    expect(applied[0]).toBe("0001_foundation.sql");
    expect(logged).toEqual([...applied.map((n) => `applied ${n}`), `done (${applied.length} applied)`]);
  });

  it("refuses to run without MIGRATION_DATABASE_URL", async () => {
    const { main } = await import("../src/migrate/cli");
    await expect(main({}, () => undefined)).rejects.toThrow(/MIGRATION_DATABASE_URL/);
  });
});
