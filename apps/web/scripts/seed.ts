/**
 * Local demo seed (PROTOTYPE). Recreates database qms_local with kernel, DOC and auth migrations, one demo tenant,
 * four demo users and an RGI-style SOP setup, then writes apps/web/.env.local. Demo data only; never use in production.
 */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createAuth, createAuthPool } from "@qms/auth";
import { defineDocTemplate, defineDocumentType, docManifest, installDoc, type TemplateSection } from "@qms/doc";
import { assignRole, createUser, defineNumberingScheme, defineRole, KERNEL_MIGRATIONS_DIR, runMigrations, withTenant } from "@qms/kernel";
import pg from "pg";

const SERVER_ADMIN_URL = process.env.SEED_ADMIN_URL ?? "postgresql://localhost:5433/postgres";
const DB = "qms_local";
const APP_ROLE = "qms_app_local";
const PASSWORD = "demo-password-1";
const AUTH_MIGRATIONS = fileURLToPath(new URL("../../../packages/adapters/auth/migrations", import.meta.url));

const url = (user?: string, password?: string) => {
  const u = new URL(SERVER_ADMIN_URL);
  u.pathname = `/${DB}`;
  if (user) u.username = user;
  if (password) u.password = password;
  return u.toString();
};

const SOP_SECTIONS: TemplateSection[] = [
  { key: "purpose", number: "1", heading: "Purpose", contentType: "text", required: true, allowNa: false },
  { key: "scope", number: "2", heading: "Scope", contentType: "text", required: true, allowNa: false },
  { key: "definition", number: "3", heading: "Definition", contentType: "list", required: true, allowNa: true },
  { key: "health_safety", number: "4", heading: "Health & Safety", contentType: "text", required: true, allowNa: true },
  { key: "responsibility", number: "5", heading: "Responsibility", contentType: "text", required: true, allowNa: false },
  { key: "material", number: "6", heading: "Material", contentType: "list", required: true, allowNa: true },
  { key: "procedure", number: "7", heading: "Procedure", contentType: "procedure", required: true, allowNa: false },
  { key: "calibrations", number: "8", heading: "Calibrations", contentType: "text", required: true, allowNa: true },
  { key: "process_map", number: "9", heading: "Process map or flow chart", contentType: "text", required: true, allowNa: true },
  { key: "reference", number: "10", heading: "Reference", contentType: "list", required: true, allowNa: true },
  { key: "cross_reference", number: "11", heading: "Cross reference", contentType: "list", required: true, allowNa: true },
  { key: "annexures", number: "12", heading: "Annexures", contentType: "list", required: true, allowNa: true },
  { key: "abbreviations", number: "13", heading: "Abbreviations", contentType: "list", required: false, allowNa: true },
];

const USERS = [
  { email: "author@demo.local", name: "Demo Author", role: "author" },
  { email: "checker@demo.local", name: "Demo Checker", role: "checker" },
  { email: "approver@demo.local", name: "Demo Approver", role: "approver" },
  { email: "controller@demo.local", name: "Demo Document Controller", role: "doc_admin" },
] as const;

async function main(): Promise<void> {
  const appRolePassword = randomBytes(18).toString("base64url");
  const server = new pg.Client({ connectionString: SERVER_ADMIN_URL });
  await server.connect();
  await server.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [DB]);
  await server.query(`DROP DATABASE IF EXISTS ${DB}`);
  await server.query(`CREATE DATABASE ${DB}`);
  await server.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
        CREATE ROLE ${APP_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS;
      END IF; END $$`);
  await server.query(`ALTER ROLE ${APP_ROLE} PASSWORD '${appRolePassword}'`);
  await server.end();

  const admin = new pg.Pool({ connectionString: url() });
  for (const dir of [KERNEL_MIGRATIONS_DIR, docManifest.migrationsDir, AUTH_MIGRATIONS]) {
    for (const name of await runMigrations(admin, dir)) console.log(`migrated ${name}`);
  }
  await admin.query(`GRANT qms_app_role TO ${APP_ROLE}`);
  const tenant = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES ('Reach Global India (demo)') RETURNING id`);
  const tenantId = (tenant.rows as [{ id: string }])[0].id;
  await admin.end();

  const appUrl = url(APP_ROLE, appRolePassword);
  const app = new pg.Pool({ connectionString: appUrl });
  const ids = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "author", name: "Author", permissions: ["doc.document.create", "doc.revision.author"] });
    await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check"] });
    await defineRole(c, { key: "approver", name: "Approver", permissions: ["doc.revision.approve"] });
    await defineRole(c, { key: "doc_admin", name: "Document controller", permissions: ["doc.admin"] });
    const out: Record<string, string> = {};
    for (const u of USERS) {
      const userId = await createUser(c, { email: u.email, displayName: u.name });
      await assignRole(c, { userId, roleKey: u.role, reason: "Demo seed" });
      out[u.role] = userId;
    }
    return out;
  });
  const controllerId = ids.doc_admin;
  if (controllerId === undefined) throw new Error("controller user was not created");

  const authPool = createAuthPool(appUrl);
  const auth = createAuth({ authPool, secret: "seed-only-secret-0123456789-abcdefghij", baseURL: "http://localhost:3000", plugins: [] });
  for (const u of USERS) await auth.api.signUpEmail({ body: { email: u.email, password: PASSWORD, name: u.name } });
  await authPool.end();

  await withTenant(app, { tenantId, userId: controllerId }, async (c) => {
    // Demo choice for Q-036 (open question for each tenant): no-change periodic revisions require training.
    await installDoc(c, { periodicNoChangeRequiresTraining: true });
    await defineNumberingScheme(c, { key: "sop", pattern: "RGI-SOP-{DEPT}-{SEQ}", padding: 3 });
    await defineNumberingScheme(c, { key: "qm", pattern: "RGI-QM-{SEQ}", padding: 3 });
    await defineDocTemplate(c, { key: "rgi_sop", sections: SOP_SECTIONS });
    await defineDocumentType(c, {
      code: "SOP",
      name: "Standard Operating Procedure",
      numberingScheme: "sop",
      usesDepartment: true,
      authoringMode: "structured",
      templateKey: "rgi_sop",
      reviewIntervalMonths: 24,
      reviewOffsetDays: 1,
    });
    await defineDocumentType(c, { code: "QM", name: "Quality Manual", numberingScheme: "qm", usesDepartment: false, authoringMode: "file", reviewIntervalMonths: 24 });
  });
  await app.end();

  writeFileSync(
    new URL("../.env.local", import.meta.url),
    [
      "# Written by scripts/seed.ts (local demo only)",
      `DATABASE_URL=${appUrl}`,
      `QMS_TENANT_ID=${tenantId}`,
      `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`,
      "BETTER_AUTH_URL=http://localhost:3000",
      "",
    ].join("\n"),
  );
  console.log(`\nDemo tenant ${tenantId} ready. Sign in at http://localhost:3000 with password "${PASSWORD}" as:`);
  for (const u of USERS) console.log(`  ${u.email.padEnd(24)} ${u.name}`);
}

await main();
