import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadMigrationConfig } from "../config";
import { runMigrations } from "./runner";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations", import.meta.url));

/** `pnpm migrate`: applies kernel migrations to MIGRATION_DATABASE_URL. */
export async function main(env: Record<string, string | undefined>, log: (message: string) => void): Promise<string[]> {
  const { migrationDatabaseUrl } = loadMigrationConfig(env);
  const pool = new pg.Pool({ connectionString: migrationDatabaseUrl });
  try {
    const applied = await runMigrations(pool, MIGRATIONS_DIR);
    for (const name of applied) log(`applied ${name}`);
    log(`done (${applied.length} applied)`);
    return applied;
  } finally {
    await pool.end();
  }
}

/* v8 ignore next 3 -- script entry point (`pnpm migrate`); main() itself is fully covered by tests */
if (import.meta.main) {
  await main(process.env, console.log);
}
