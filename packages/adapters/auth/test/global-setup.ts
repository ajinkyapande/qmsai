import { fileURLToPath } from "node:url";
import { KERNEL_MIGRATIONS_DIR, runMigrations } from "@qms/kernel";
import pg from "pg";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    adminUrl: string;
    appUrl: string;
  }
}

const TEST_DB = "qms_auth_test";
const APP_ROLE = "qms_app_test";

function withDatabase(url: string, user?: string): string {
  const u = new URL(url);
  u.pathname = `/${TEST_DB}`;
  if (user) {
    u.username = user;
    u.password = user;
  }
  return u.toString();
}

export default async function setup(project: TestProject): Promise<void> {
  const serverAdminUrl = process.env.TEST_ADMIN_URL ?? "postgresql://localhost:5433/postgres";
  const server = new pg.Client({ connectionString: serverAdminUrl });
  await server.connect();
  try {
    await server.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [TEST_DB]);
    await server.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
    await server.query(`CREATE DATABASE ${TEST_DB}`);
    await server.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
        CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_ROLE}' NOSUPERUSER NOBYPASSRLS;
      END IF; END $$`);
  } finally {
    await server.end();
  }
  const admin = new pg.Pool({ connectionString: withDatabase(serverAdminUrl) });
  try {
    await runMigrations(admin, KERNEL_MIGRATIONS_DIR);
    await runMigrations(admin, fileURLToPath(new URL("../migrations", import.meta.url)));
    await admin.query(`GRANT qms_app_role TO ${APP_ROLE}`);
  } finally {
    await admin.end();
  }
  project.provide("adminUrl", withDatabase(serverAdminUrl));
  project.provide("appUrl", withDatabase(serverAdminUrl, APP_ROLE));
}
