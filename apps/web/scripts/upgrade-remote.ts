/**
 * Upgrades the remote demo database in place (PROTOTYPE tooling): applies pending migrations and adds what newer
 * releases need (periodic reviewer role and user, periodic review settings). Existing users and passwords are kept.
 * Safe to run again: every step checks first.
 *
 * Usage (from apps/web, after `vercel env pull .env.supabase.local`):
 *   SEED_TARGET_URL=$POSTGRES_URL_NON_POOLING npx tsx scripts/upgrade-remote.ts
 * Reads DATABASE_URL, AUTH_DATABASE_URL, QMS_TENANT_ID and BETTER_AUTH_URL from apps/web/.env.deploy.local;
 * appends new logins to apps/web/.demo-credentials.vercel.local.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createAuth, createAuthPool } from "@qms/auth";
import { configurePeriodicReview, docManifest } from "@qms/doc";
import { assignRole, createUser, defineRole, KERNEL_MIGRATIONS_DIR, runMigrations, withTenant } from "@qms/kernel";
import pg from "pg";

const TLS = "?uselibpqcompat=true&sslmode=require";
const withTls = (u: string) => `${u.split("?")[0]}${TLS}`;
const env = Object.fromEntries(
  readFileSync(new URL("../.env.deploy.local", import.meta.url), "utf8")
    .split("\n")
    .map((l) => /^([A-Z_]+)=(.*)$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [m[1] as string, m[2] as string]),
);
const need = (k: string): string => {
  const v = env[k] ?? process.env[k];
  if (!v) throw new Error(`${k} missing`);
  return v;
};
const target = process.env.SEED_TARGET_URL;
if (!target) throw new Error("SEED_TARGET_URL (admin connection) is required");
const tenantId = need("QMS_TENANT_ID");
const AUTH_MIGRATIONS = fileURLToPath(new URL("../../../packages/adapters/auth/migrations", import.meta.url));

function strongPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789AB";
  const chars = [...randomBytes(16)].map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

const admin = new pg.Pool({ connectionString: withTls(target) });
for (const dir of [KERNEL_MIGRATIONS_DIR, docManifest.migrationsDir, AUTH_MIGRATIONS]) {
  for (const name of await runMigrations(admin, dir)) console.log(`migrated ${name}`);
}
await admin.end();

const app = new pg.Pool({ connectionString: withTls(need("DATABASE_URL")) });
const reviewer = { email: "reviewer@qms-demo.example", name: "Ravi Reviewer" };
const state = await withTenant(app, { tenantId }, async (c) => {
  const role = await c.query(`SELECT 1 FROM kernel.role WHERE key = 'reviewer'`);
  if (role.rowCount === 0) {
    await defineRole(c, { key: "reviewer", name: "Periodic reviewer", permissions: ["doc.revision.review"] });
    console.log("defined role reviewer");
  }
  const existing = await c.query(`SELECT id FROM kernel.app_user WHERE email = $1`, [reviewer.email]);
  let created = false;
  if (existing.rowCount === 0) {
    const userId = await createUser(c, { email: reviewer.email, displayName: reviewer.name });
    await assignRole(c, { userId, roleKey: "reviewer", reason: "Demo upgrade: periodic review" });
    created = true;
    console.log("created user reviewer");
  }
  const controller = await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = 'controller@qms-demo.example'`);
  const settings = await c.query<{ mode: string | null }>(`SELECT periodic_no_change_mode AS mode FROM doc.settings`);
  return { created, controllerId: (controller.rows as [{ id: string }])[0].id, configured: settings.rows[0]?.mode != null };
});

if (state.created) {
  const password = strongPassword();
  const authPool = createAuthPool(withTls(need("AUTH_DATABASE_URL")), "role");
  const auth = createAuth({ authPool, secret: randomBytes(32).toString("base64url"), baseURL: need("BETTER_AUTH_URL"), plugins: [], allowSignUp: true });
  await auth.api.signUpEmail({ body: { email: reviewer.email, password, name: reviewer.name } });
  await authPool.end();
  appendFileSync(
    new URL("../.demo-credentials.vercel.local", import.meta.url),
    `${reviewer.name.padEnd(16)} ${reviewer.email.padEnd(28)} ${password}   periodic reviews of effective documents\n`,
    { mode: 0o600 },
  );
  console.log("reviewer login added to .demo-credentials.vercel.local");
}

if (!state.configured) {
  await withTenant(app, { tenantId, userId: state.controllerId }, (c) =>
    configurePeriodicReview(c, { noChangeMode: "new_revision", reminderDays: [30, 15, 0], escalateAfterDays: 7, escalateToPermission: "doc.admin" }),
  );
  console.log("configured periodic review (new revision; reminders 30/15/0; escalate after 7 days)");
}
await app.end();
console.log("remote demo is up to date");
