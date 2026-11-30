import { z } from "zod";

const PostgresUrl = z.string().regex(/^postgres(ql)?:\/\//);

function requirePostgresUrl(env: Record<string, string | undefined>, key: string): string {
  const parsed = PostgresUrl.safeParse(env[key]);
  if (!parsed.success) {
    throw new Error(`Invalid configuration: ${key} must be a postgres:// or postgresql:// URL`);
  }
  return parsed.data;
}

/** Runtime configuration, validated at start-up (KER-REQ-032). */
export function loadConfig(env: Record<string, string | undefined>): { databaseUrl: string } {
  return { databaseUrl: requirePostgresUrl(env, "DATABASE_URL") };
}

/** Configuration for the migration command (admin connection). */
export function loadMigrationConfig(env: Record<string, string | undefined>): { migrationDatabaseUrl: string } {
  return { migrationDatabaseUrl: requirePostgresUrl(env, "MIGRATION_DATABASE_URL") };
}
