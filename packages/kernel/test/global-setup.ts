import { fileURLToPath } from "node:url";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { runMigrations } from "../src/migrate/runner";

declare module "vitest" {
  export interface ProvidedContext {
    /** Admin connection to the server (used to create scratch databases). */
    serverAdminUrl: string;
    /** Admin (owner) connection to the migrated test database. */
    adminUrl: string;
    /** Runtime connection as a member of qms_app_role (subject to RLS). */
    appUrl: string;
  }
}

const TEST_DB = "qms_test";
const APP_ROLE = "qms_app_test";

function withDatabase(url: string, database: string, user?: string, password?: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  if (user) u.username = user;
  if (password) u.password = password;
  return u.toString();
}

export default async function setup(project: TestProject): Promise<void> {
  const serverAdminUrl = process.env.TEST_ADMIN_URL ?? "postgresql://localhost:5433/postgres";
  const server = new pg.Client({ connectionString: serverAdminUrl });
  await server.connect();
  try {
    await server.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [TEST_DB],
    );
    await server.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
    await server.query(`CREATE DATABASE ${TEST_DB}`);
    await server.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
          CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_ROLE}' NOSUPERUSER NOBYPASSRLS;
        END IF;
      END $$`);
  } finally {
    await server.end();
  }

  const adminUrl = withDatabase(serverAdminUrl, TEST_DB);
  const admin = new pg.Pool({ connectionString: adminUrl });
  try {
    await runMigrations(admin, fileURLToPath(new URL("../migrations", import.meta.url)));
    await admin.query(`GRANT qms_app_role TO ${APP_ROLE}`);
  } finally {
    await admin.end();
  }

  project.provide("serverAdminUrl", serverAdminUrl);
  project.provide("adminUrl", adminUrl);
  project.provide("appUrl", withDatabase(serverAdminUrl, TEST_DB, APP_ROLE, APP_ROLE));
}
