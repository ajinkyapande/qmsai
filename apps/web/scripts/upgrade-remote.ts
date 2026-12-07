/**
 * Upgrades the remote demo database in place (PROTOTYPE tooling): applies pending migrations and adds what newer
 * releases need, without touching existing users or passwords. Safe to run again: every step checks first.
 *  - periodic review: reviewer role/user, review settings
 *  - administration: admin role and user (invitations by e-mail)
 *  - PDFs: layout settings, private Supabase Storage bucket, stored PDF for every approved revision
 *  - training (PEO): trainer/training-admin/staff roles, trainer user, everyone in "staff", training settings and
 *    matrix, then delivers past DOC events so existing approved/effective SOPs get their training assignments
 *  - change control (MGT): demo roles for the existing users, numbering, functions and the six change types
 *  - quality policy and objectives (MGT): top-management and Management Representative demo roles
 *  - organisation (MGT): HR/Admin, organisation approver and communication-log demo roles
 *  - supplier quality (SUP): demo roles, classes, scopes and evaluation criteria
 *  - nonconformance and CAPA (QEV): demo roles, numbering and severities
 *  - internal audit (QEV): auditor role, QA Head audit permission, RGI-IA numbering
 *  - complaints (CUS): demo roles, numbering, demo screening questions and report types
 *  - advisory notices / recall (CUS): coordinator and approver demo roles, RGI-AN numbering
 *  - management review (MGT): preparer and chair demo roles, RGI-MRM numbering
 *  - equipment (EQP): demo roles, RGI-EQ numbering, reminders 30/15/0
 *  - environment (EQP): monitoring and disposition roles, demo cleanroom with demo limits
 *  - validation (VAL): demo roles, RGI-VP numbering
 *  - production (OPS): demo roles, RGI-LOT numbering, demo pouch product and route
 *  - design control (DDV): demo roles, RGI-DP numbering
 *
 * Usage (from apps/web, after `vercel env pull .env.supabase.local`):
 *   SEED_TARGET_URL=$POSTGRES_URL_NON_POOLING npx tsx scripts/upgrade-remote.ts
 * Reads DATABASE_URL, AUTH_DATABASE_URL, QMS_TENANT_ID and BETTER_AUTH_URL from apps/web/.env.deploy.local;
 * appends new logins to apps/web/.demo-credentials.vercel.local. DEPLOY_ENV_FILE and CREDENTIALS_OUT (paths relative to
 * scripts/) point it at another environment, such as staging.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createAuth, createAuthPool } from "@qms/auth";
import { configurePeriodicReview, docManifest } from "@qms/doc";
import { assignRole, createUser, defineRole, dispatchEvents, KERNEL_MIGRATIONS_DIR, runMigrations, withTenant } from "@qms/kernel";
import { mgtManifest } from "@qms/mgt";
import { supManifest } from "@qms/sup";
import { qevManifest } from "@qms/qev";
import { cusManifest } from "@qms/cus";
import { eqpManifest } from "@qms/eqp";
import { valManifest } from "@qms/val";
import { ddvManifest } from "@qms/ddv";
import { opsManifest } from "@qms/ops";
import { peoManifest, peoSubscriber, reconcileAssignments } from "@qms/peo";
import pg from "pg";
import { configureReadAcknowledgement, storeApprovedPdf } from "@qms/doc";
import { supabaseFileStore } from "@qms/storage";
import { setupChangeControl, setupChangeControlRoles, setupDesign, setupDesignRoles, setupEnvironment, setupProduction, setupProductionRoles, setupValidation, setupValidationRoles, setupEquipment, setupEquipmentRoles, setupManagementReview, setupComplaintRoles, setupComplaints, setupNotices, setupInternalAudit, setupQualityEvents, setupQualityRoles, setupSupplierRoles, setupSuppliers, setupFormsAndExternal, setupLayout, setupTraining } from "./seed";

const TLS = "?uselibpqcompat=true&sslmode=require";
const withTls = (u: string) => `${u.split("?")[0]}${TLS}`;
const env = Object.fromEntries(
  readFileSync(new URL(process.env.DEPLOY_ENV_FILE ?? "../.env.deploy.local", import.meta.url), "utf8")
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
for (const dir of [KERNEL_MIGRATIONS_DIR, docManifest.migrationsDir, peoManifest.migrationsDir, mgtManifest.migrationsDir, supManifest.migrationsDir, qevManifest.migrationsDir, cusManifest.migrationsDir, eqpManifest.migrationsDir, valManifest.migrationsDir, opsManifest.migrationsDir, ddvManifest.migrationsDir, AUTH_MIGRATIONS]) {
  for (const name of await runMigrations(admin, dir)) console.log(`migrated ${name}`);
}
await admin.end();

const ROLES = [
  { key: "admin", name: "Administrator", permissions: ["kernel.user.admin"] },
  { key: "reviewer", name: "Periodic reviewer", permissions: ["doc.revision.review"] },
  { key: "trainer", name: "Trainer", permissions: ["peo.assessment.author", "peo.training.verify"] },
  { key: "training_admin", name: "Training administrator", permissions: ["peo.admin"] },
  { key: "staff", name: "Staff (trained on SOPs)", permissions: [] },
];
const NEW_USERS = [
  { email: "admin@qms-demo.example", name: "Adi Admin", roles: ["admin"], does: "administrator: invites users, assigns roles" },
  { email: "reviewer@qms-demo.example", name: "Ravi Reviewer", roles: ["reviewer"], does: "periodic reviews of effective documents" },
  { email: "trainer@qms-demo.example", name: "Tara Trainer", roles: ["trainer"], does: "writes assessment questions, verifies training" },
];

// Demo logins (admin, reviewer, trainer, staff role for everyone) are only created for the original demo data; after
// `pnpm reset:data` the company has one administrator and this script must not add anyone.
const DEMO_USERS = process.env.DEMO_USERS === "1";
const app = new pg.Pool({ connectionString: withTls(need("DATABASE_URL")) });
const created = await withTenant(app, { tenantId }, async (c) => {
  for (const r of ROLES) {
    if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = $1`, [r.key])).rowCount === 0) {
      await defineRole(c, r);
      console.log(`defined role ${r.key}`);
    }
  }
  // DOC-REQ-050: approvers and document controllers may open superseded revisions (demo choice).
  for (const roleKey of ["approver", "doc_admin"]) {
    const perms = (await c.query<{ permission: string }>(`SELECT permission FROM kernel.role_permission WHERE role_key = $1`, [roleKey])).rows.map((r) => r.permission);
    const name = (await c.query<{ name: string }>(`SELECT name FROM kernel.role WHERE key = $1`, [roleKey])).rows[0]?.name;
    if (name !== undefined && !perms.includes("doc.revision.view_superseded")) {
      await defineRole(c, { key: roleKey, name, permissions: [...perms, "doc.revision.view_superseded"] });
      console.log(`role ${roleKey}: may open superseded revisions`);
    }
  }
  const made: typeof NEW_USERS = [];
  for (const u of DEMO_USERS ? NEW_USERS : []) {
    if ((await c.query(`SELECT 1 FROM kernel.app_user WHERE email = $1`, [u.email])).rowCount !== 0) continue;
    const userId = await createUser(c, { email: u.email, displayName: u.name });
    for (const role of u.roles) await assignRole(c, { userId, roleKey: role, reason: "Demo upgrade" });
    made.push(u);
    console.log(`created user ${u.email}`);
  }
  const missing = await c.query<{ id: string; email: string }>(
    `SELECT u.id, u.email FROM kernel.app_user u WHERE NOT EXISTS (SELECT 1 FROM kernel.user_role r WHERE r.user_id = u.id AND r.role_key = 'staff')`,
  );
  for (const u of DEMO_USERS ? missing.rows : []) await assignRole(c, { userId: u.id, roleKey: "staff", reason: "Demo upgrade: training matrix" });
  if (DEMO_USERS && missing.rows.length > 0) console.log(`added ${missing.rows.length} users to role staff`);
  const controller = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = 'controller@qms-demo.example'`)).rows[0] ?? (await c.query<{ id: string }>(`SELECT u.id FROM kernel.app_user u JOIN kernel.user_role r ON r.user_id = u.id WHERE r.role_key = 'admin' ORDER BY u.created_at LIMIT 1`)).rows[0] ?? { id: "" };
  if (DEMO_USERS && (await c.query(`SELECT 1 FROM kernel.user_role WHERE user_id = $1 AND role_key = 'training_admin'`, [controller.id])).rowCount === 0) {
    await assignRole(c, { userId: controller.id, roleKey: "training_admin", reason: "Demo upgrade" });
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'review_chair'`)).rowCount === 0) {
    await setupChangeControlRoles(c);
    console.log("defined MGT roles (change control, policy, objectives) for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'supplier_approver'`)).rowCount === 0) {
    await setupSupplierRoles(c);
    console.log("defined supplier-quality roles for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'internal_auditor'`)).rowCount === 0) {
    await setupQualityRoles(c);
    console.log("defined NCR, CAPA and internal-audit roles for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'notice_approver'`)).rowCount === 0) {
    await setupComplaintRoles(c);
    console.log("defined complaint and advisory-notice roles for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'env_monitor'`)).rowCount === 0) {
    await setupEquipmentRoles(c);
    console.log("defined equipment roles for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'validation_approver'`)).rowCount === 0) {
    await setupValidationRoles(c);
    console.log("defined validation roles for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'design_approver'`)).rowCount === 0) {
    await setupDesignRoles(c);
    console.log("defined design control roles for the demo users");
  }
  if ((await c.query(`SELECT 1 FROM kernel.role WHERE key = 'qa_release'`)).rowCount === 0) {
    await setupProductionRoles(c);
    console.log("defined production roles for the demo users");
  }
  return { made, controllerId: controller.id };
});

if (created.made.length > 0) {
  const authPool = createAuthPool(withTls(need("AUTH_DATABASE_URL")), "role");
  const auth = createAuth({ authPool, secret: randomBytes(32).toString("base64url"), baseURL: need("BETTER_AUTH_URL"), plugins: [], allowSignUp: true });
  for (const u of created.made) {
    const password = strongPassword();
    await auth.api.signUpEmail({ body: { email: u.email, password, name: u.name } });
    appendFileSync(new URL(process.env.CREDENTIALS_OUT ?? "../.demo-credentials.vercel.local", import.meta.url), `${u.name.padEnd(16)} ${u.email.padEnd(28)} ${password}   ${u.does}\n`, { mode: 0o600 });
    console.log(`login for ${u.email} added to .demo-credentials.vercel.local`);
  }
  await authPool.end();
}

await withTenant(app, { tenantId, userId: created.controllerId }, async (c) => {
  if ((await c.query(`SELECT periodic_no_change_mode FROM doc.settings WHERE periodic_no_change_mode IS NOT NULL`)).rowCount === 0) {
    await configurePeriodicReview(c, { noChangeMode: "new_revision", reminderDays: [30, 15, 0], escalateAfterDays: 7, escalateToPermission: "doc.admin" });
    console.log("configured periodic review");
  }
  if ((await c.query(`SELECT 1 FROM doc.settings WHERE read_ack_mode IS NOT NULL`)).rowCount === 0) {
    await configureReadAcknowledgement(c, { mode: "when_no_training" });
    console.log("configured read acknowledgement (when_no_training)");
  }
  if ((await c.query(`SELECT 1 FROM doc.settings WHERE company_name IS NOT NULL`)).rowCount === 0) {
    await setupLayout(c);
    console.log("configured PDF layout");
  }
  if ((await c.query(`SELECT 1 FROM doc.document_type WHERE code = 'FORM'`)).rowCount === 0) {
    await setupFormsAndExternal(c, created.controllerId);
    console.log("defined form type FORM and registered 3 external standards");
  }
  if ((await c.query(`SELECT 1 FROM mgt.settings`)).rowCount === 0) {
    await setupChangeControl(c);
    console.log("installed change control (numbering RGI-CC, functions QA/Production, six change types)");
  }
  if ((await c.query(`SELECT 1 FROM sup.scope`)).rowCount === 0) {
    await setupSuppliers(c);
    console.log("installed supplier quality (demo classes, scopes, criteria)");
  }
  if ((await c.query(`SELECT 1 FROM qev.settings`)).rowCount === 0) {
    await setupQualityEvents(c);
    console.log("configured NCR & CAPA (demo severities, RGI-NCR / RGI-CAPA numbering)");
  }
  if ((await c.query(`SELECT 1 FROM qev.settings WHERE audit_scheme IS NOT NULL`)).rowCount === 0) {
    await setupInternalAudit(c);
    console.log("configured internal audits (RGI-IA numbering)");
  }
  if ((await c.query(`SELECT 1 FROM cus.settings`)).rowCount === 0) {
    await setupComplaints(c);
    console.log("configured complaints (RGI-CMP / RGI-VIG numbering, demo questions and report types)");
  }
  if ((await c.query(`SELECT 1 FROM cus.settings WHERE notice_scheme IS NOT NULL`)).rowCount === 0) {
    await setupNotices(c);
    console.log("configured advisory notices (RGI-AN numbering)");
  }
  if ((await c.query(`SELECT 1 FROM mgt.settings WHERE review_scheme IS NOT NULL`)).rowCount === 0) {
    await setupManagementReview(c);
    console.log("configured management reviews (RGI-MRM numbering)");
  }
  if ((await c.query(`SELECT 1 FROM eqp.settings`)).rowCount === 0) {
    await setupEquipment(c);
    console.log("configured equipment (RGI-EQ numbering, reminders 30/15/0)");
  }
  if ((await c.query(`SELECT 1 FROM eqp.area`)).rowCount === 0) {
    await setupEnvironment(c);
    console.log("defined demo cleanroom monitoring (Q-029 limits marked demo)");
  }
  if ((await c.query(`SELECT 1 FROM val.settings`)).rowCount === 0) {
    await setupValidation(c);
    console.log("configured validation (RGI-VP numbering)");
  }
  if ((await c.query(`SELECT 1 FROM ddv.settings`)).rowCount === 0) {
    await setupDesign(c);
    console.log("configured design control (RGI-DP numbering)");
  }
  if ((await c.query(`SELECT 1 FROM ops.settings`)).rowCount === 0) {
    await setupProduction(c);
    console.log("configured production (RGI-LOT numbering, demo pouch route)");
  }
  if ((await c.query(`SELECT 1 FROM peo.settings`)).rowCount === 0) {
    await setupTraining(c);
    console.log("configured training (demo rules) and matrix");
  }
});

// PDFs (DOC-REQ-061): private bucket, then the stored PDF of every approved revision that has none yet.
const files = supabaseFileStore({ url: need("SUPABASE_URL"), serviceKey: need("SUPABASE_SERVICE_ROLE_KEY"), bucket: "qms-files" });
console.log(`bucket qms-files: ${await files.ensureBucket()}`);
const missingPdfs = await withTenant(app, { tenantId }, (c) =>
  c.query<{ id: string }>(`SELECT id FROM doc.revision WHERE status IN ('approved','effective','superseded','obsolete') AND pdf_file_id IS NULL`),
);
for (const { id } of missingPdfs.rows) await storeApprovedPdf(app, tenantId, files, id);
console.log(`stored ${missingPdfs.rows.length} approved PDFs`);

const events = await dispatchEvents(app, tenantId, [peoSubscriber]);
const training = await reconcileAssignments(app, tenantId);
console.log(`events delivered ${events.delivered} (failed ${events.failed}); training assignments added ${training.assigned}`);
await app.end();
console.log("remote demo is up to date");
