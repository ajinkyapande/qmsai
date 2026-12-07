/**
 * Deletes ALL records and users of the demo tenant and leaves a ready, empty company with ONE administrator (PROTOTYPE
 * tooling, user decision 2026-12-04). It keeps the database structure and the company itself, truncates every table of
 * the kernel, the modules and the sign-in records, then re-creates the setup (roles, numbering, document types,
 * workflows, settings, the demo product route) exactly as the seed does, and a single administrator whose only role is
 * Administrator: that person creates every other user from the Users page.
 *
 *   CONFIRM_RESET=local  npx tsx scripts/reset-data.ts local     (the local demo database qms_local)
 *   CONFIRM_RESET=remote SEED_TARGET_URL=<admin url> npx tsx scripts/reset-data.ts remote   (the live Supabase demo)
 *
 * Without CONFIRM_RESET set to the same word it only prints what it would delete. Cannot be undone.
 * The administrator's password is written to apps/web/.demo-credentials.local (or .demo-credentials.vercel.local).
 */
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createAuth, createAuthPool } from "@qms/auth";
import { assignRole, createUser, removeRole, withTenant } from "@qms/kernel";
import pg from "pg";
import {
  defineBaseRoles,
  provisionSettings,
  setupChangeControlRoles,
  setupComplaintRoles,
  setupDesignRoles,
  setupEquipmentRoles,
  setupProductionRoles,
  setupQualityRoles,
  setupSupplierRoles,
  setupValidationRoles,
} from "./seed";

const mode = process.argv[2];
if (mode !== "local" && mode !== "remote") throw new Error("usage: reset-data.ts local|remote");
const REMOTE = mode === "remote";
const confirmed = process.env.CONFIRM_RESET === mode;

const readEnv = (file: string): Record<string, string> =>
  existsSync(new URL(file, import.meta.url))
    ? Object.fromEntries(
        readFileSync(new URL(file, import.meta.url), "utf8")
          .split("\n")
          .map((l) => /^([A-Z_]+)="?(.*?)"?$/.exec(l.trim()))
          .filter((m): m is RegExpExecArray => m !== null)
          .map((m) => [m[1] as string, m[2] as string]),
      )
    : {};
const deployEnv = readEnv(REMOTE ? (process.env.DEPLOY_ENV_FILE ?? "../.env.deploy.local") : "../.env.local");
const supabaseEnv = REMOTE ? readEnv(process.env.SUPABASE_ENV_FILE ?? "../.env.supabase.local") : {};
const need = (k: string, from = deployEnv): string => {
  const v = from[k] ?? process.env[k];
  if (!v) throw new Error(`${k} is missing`);
  return v;
};
const TLS = "?uselibpqcompat=true&sslmode=require";
const withTls = (u: string) => `${u.split("?")[0]}${TLS}`;

const tenantId = need("QMS_TENANT_ID");
const adminUrl = REMOTE ? withTls(need("SEED_TARGET_URL", process.env as Record<string, string>)) : (() => {
  const u = new URL(process.env.SEED_ADMIN_URL ?? "postgresql://localhost:5433/postgres");
  u.pathname = "/qms_local";
  return u.toString();
})();
const appUrl = REMOTE ? withTls(need("DATABASE_URL")) : need("DATABASE_URL");
const SCHEMAS = ["kernel", "doc", "peo", "mgt", "sup", "qev", "cus", "eqp", "val", "ops", "ddv", "qms_auth"];

const ADMIN = { email: "admin@qms-demo.example", name: "Adi Admin" };
// Roles the administrator holds only while the company is being set up (each module's settings need its admin permission).
const SETUP_ROLES = ["doc_admin", "training_admin", "mgt_admin", "sup_admin", "qev_admin", "cus_admin", "eqp_admin", "val_admin", "ops_admin", "ddv_admin"];

function strongPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789AB";
  const chars = [...randomBytes(16)].map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

const admin = new pg.Pool({ connectionString: adminUrl });
const host = new URL(adminUrl);
console.log(`Target: ${REMOTE ? "REMOTE (live demo)" : "local"} database "${host.pathname.slice(1)}" on ${host.hostname}, tenant ${tenantId}`);
const tables = (await admin.query<{ schemaname: string; tablename: string }>(`SELECT schemaname, tablename FROM pg_tables WHERE schemaname = ANY($1) ORDER BY 1, 2`, [SCHEMAS])).rows;
const counts: string[] = [];
for (const [label, sql] of [
  ["users", `SELECT count(*) FROM kernel.app_user`],
  ["documents", `SELECT count(*) FROM doc.document`],
  ["revisions", `SELECT count(*) FROM doc.revision`],
  ["signatures", `SELECT count(*) FROM kernel.signature`],
  ["audit events", `SELECT count(*) FROM kernel.audit_event`],
  ["batches", `SELECT count(*) FROM ops.batch`],
  ["nonconformances", `SELECT count(*) FROM qev.nc`],
  ["suppliers", `SELECT count(*) FROM sup.supplier`],
  ["login records", `SELECT count(*) FROM qms_auth."user"`],
] as const) counts.push(`${label}: ${(await admin.query<{ count: string }>(sql)).rows[0]?.count}`);
console.log(`Will delete the contents of ${tables.length} tables. Now holding: ${counts.join(", ")}.`);
if (!confirmed) {
  console.log(`Nothing deleted. Run again with CONFIRM_RESET=${mode} to proceed.`);
  await admin.end();
  process.exit(0);
}

// 1. Empty every table. The append-only protections are triggers: they are switched off for this one deliberate reset.
const client = await admin.connect();
try {
  await client.query("BEGIN");
  const list = tables.map((t) => `"${t.schemaname}"."${t.tablename}"`);
  for (const t of list) await client.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  await client.query(`TRUNCATE ${list.join(", ")} RESTART IDENTITY CASCADE`);
  for (const t of list) await client.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
  await client.query("COMMIT");
  console.log(`emptied ${tables.length} tables`);
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  client.release();
}
await admin.end();

// 2. Stored files and local leftovers.
if (REMOTE) {
  const base = need("SUPABASE_URL", supabaseEnv);
  const res = await fetch(`${base}/storage/v1/bucket/qms-files/empty`, { method: "POST", headers: { Authorization: `Bearer ${need("SUPABASE_SERVICE_ROLE_KEY", supabaseEnv)}` } });
  console.log(`stored files: ${res.ok ? "bucket emptied" : `not emptied (HTTP ${res.status})`}`);
} else {
  for (const dir of [new URL("../.files.local/", import.meta.url)]) if (existsSync(dir)) for (const f of readdirSync(dir)) rmSync(new URL(f, dir), { recursive: true, force: true });
  rmSync(new URL("../.mail-outbox.local", import.meta.url), { force: true });
  console.log("local stored files and mail outbox cleared");
}

// 3. The company's setup, as the seed makes it, and ONE administrator.
const app = new pg.Pool({ connectionString: appUrl });
const adminId = await withTenant(app, { tenantId }, async (c) => {
  await defineBaseRoles(c);
  await setupChangeControlRoles(c);
  await setupSupplierRoles(c);
  await setupQualityRoles(c);
  await setupComplaintRoles(c);
  await setupEquipmentRoles(c);
  await setupValidationRoles(c);
  await setupProductionRoles(c);
  await setupDesignRoles(c);
  const id = await createUser(c, { email: ADMIN.email, displayName: ADMIN.name });
  for (const roleKey of ["admin", ...SETUP_ROLES]) await assignRole(c, { userId: id, roleKey, reason: "Company setup" });
  return id;
});
await withTenant(app, { tenantId, userId: adminId }, (c) => provisionSettings(c, adminId));
await withTenant(app, { tenantId, userId: adminId }, async (c) => {
  const held = (await c.query<{ role_key: string }>(`SELECT role_key FROM kernel.user_role WHERE user_id = $1`, [adminId])).rows.map((r) => r.role_key);
  for (const roleKey of held.filter((k) => k !== "admin")) await removeRole(c, { userId: adminId, roleKey, reason: "Setup complete: roles are given by the administrator from the Users page" });
});
console.log("company setup re-created (roles, numbering, document types, workflows, settings, demo product route)");

// 4. The administrator's login.
const password = strongPassword();
const authPool = REMOTE ? createAuthPool(withTls(need("AUTH_DATABASE_URL")), "role") : createAuthPool(appUrl);
const auth = createAuth({ authPool, secret: randomBytes(32).toString("base64url"), baseURL: need("BETTER_AUTH_URL"), plugins: [], allowSignUp: true });
await auth.api.signUpEmail({ body: { email: ADMIN.email, password, name: ADMIN.name } });
await authPool.end();
await app.end();
writeFileSync(
  new URL(process.env.CREDENTIALS_OUT ?? (REMOTE ? "../.demo-credentials.vercel.local" : "../.demo-credentials.local"), import.meta.url),
  [`QMS demo (${REMOTE ? need("BETTER_AUTH_URL") : "local"}): empty company with one administrator`, "", `${ADMIN.name.padEnd(16)} ${ADMIN.email.padEnd(28)} ${password}   administrator: creates users and gives them roles`, ""].join("\n"),
  { mode: 0o600 },
);
console.log(`Done. One user: ${ADMIN.email} (password in the credentials file).`);
