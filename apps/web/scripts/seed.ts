/**
 * Local demo seed (PROTOTYPE). Recreates database qms_local with kernel, DOC and auth migrations, one demo tenant,
 * demo users, an RGI-style SOP setup and training (PEO), then writes apps/web/.env.local. Demo data only; never use in production.
 */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createAuth, createAuthPool } from "@qms/auth";
import { configureLayout, configurePeriodicReview, configureReadAcknowledgement, registerExternalDocument, defineDocTemplate, defineDocumentType, docManifest, installDoc, type TemplateSection } from "@qms/doc";
import { configureReviews, defineChangeType, defineFunction, installMgt, mgtManifest } from "@qms/mgt";
import { defineCriterion, defineScope, defineSupplierClass, installSup, supManifest } from "@qms/sup";
import { configureAudits, defineSeverity, installQev, qevManifest } from "@qms/qev";
import { defineArea, defineParameter, installEqp, eqpManifest } from "@qms/eqp";
import { installVal, valManifest } from "@qms/val";
import { installDdv, ddvManifest } from "@qms/ddv";
import { defineProduct, defineRoute, installOps, opsManifest } from "@qms/ops";
import { configureNotices, cusManifest, defineReportType, defineScreeningQuestion, installCus } from "@qms/cus";
import { configureTraining, installPeo, peoManifest, setMatrixRule } from "@qms/peo";
import { assignRole, createUser, defineNumberingScheme, defineRole, KERNEL_MIGRATIONS_DIR, runMigrations, withTenant } from "@qms/kernel";
import pg from "pg";

/**
 * Modes:
 *  - local (default): recreates database qms_local on SEED_ADMIN_URL's server (default localhost:5433).
 *  - remote: SEED_TARGET_URL = admin connection to an EXISTING empty database (e.g. Supabase, direct/session URL),
 *    SEED_POOLER_URL = transaction-pooler URL of the same project (user "postgres.<project-ref>"). Nothing is dropped.
 * Every demo user gets a unique random password, written only to apps/web/.demo-credentials.local (git-ignored).
 */
const SERVER_ADMIN_URL = process.env.SEED_ADMIN_URL ?? "postgresql://localhost:5433/postgres";
const TARGET_URL = process.env.SEED_TARGET_URL;
const POOLER_URL = process.env.SEED_POOLER_URL;
const REMOTE = TARGET_URL !== undefined;
const DB = "qms_local";
const APP_ROLE = REMOTE ? "qms_app_demo" : "qms_app_local";
const AUTH_ROLE = "qms_auth_demo";
const AUTH_MIGRATIONS = fileURLToPath(new URL("../../../packages/adapters/auth/migrations", import.meta.url));
const APP_URL = process.env.SEED_APP_URL ?? "http://localhost:3000";

const url = (user?: string, password?: string) => {
  const u = new URL(SERVER_ADMIN_URL);
  u.pathname = `/${DB}`;
  if (user) u.username = user;
  if (password) u.password = password;
  return u.toString();
};

/**
 * Supabase pooler URLs authenticate as "<role>.<project-ref>"; swap the role, keep the project reference.
 * TLS: encrypted, but the Supabase CA is not in Node's trust store, so the certificate is not verified
 * (libpq "require"). Known limitation of the demo: install the Supabase CA and use verify-full before real use.
 */
const REMOTE_TLS = "?uselibpqcompat=true&sslmode=require";
const asRole = (base: string, role: string | null, password: string | null) => {
  const u = new URL(base);
  const ref = decodeURIComponent(u.username).split(".")[1];
  if (role !== null) u.username = ref ? `${role}.${ref}` : role;
  if (password !== null) u.password = password;
  u.search = REMOTE_TLS;
  return u.toString();
};
const poolerUrlFor = (role: string, password: string) => asRole(POOLER_URL as string, role, password);

/** Readable but strong: four groups of four characters from a 32-symbol alphabet (80 bits). */
function strongPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789AB";
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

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
  { email: "admin@qms-demo.example", name: "Adi Admin", role: "admin", does: "administrator: invites users, assigns roles" },
  { email: "author@qms-demo.example", name: "Asha Author", role: "author", does: "creates SOPs, writes drafts, submits (Prepared); raises changes" },
  { email: "checker@qms-demo.example", name: "Chetan Checker", role: "checker", does: "checks (Checked) or returns with a reason; QA impact assessor" },
  { email: "approver@qms-demo.example", name: "Aarti Approver", role: "approver", does: "approves (Approved for issue), rejects, withdraws; QA Head for changes" },
  { email: "reviewer@qms-demo.example", name: "Ravi Reviewer", role: "reviewer", does: "periodic reviews of effective documents; Production impact assessor" },
  { email: "trainer@qms-demo.example", name: "Tara Trainer", role: "trainer", does: "writes assessment questions, verifies training" },
  { email: "controller@qms-demo.example", name: "Dev Controller", role: "doc_admin", does: "document controller (setup)" },
] as const;

async function prepareDatabase(appRolePassword: string, authRolePassword: string): Promise<{ adminUrl: string; appUrl: string; authUrl: string | null }> {
  if (!REMOTE) {
    const server = new pg.Client({ connectionString: SERVER_ADMIN_URL });
    await server.connect();
    await server.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [DB]);
    await server.query(`DROP DATABASE IF EXISTS ${DB}`);
    await server.query(`CREATE DATABASE ${DB}`);
    await server.end();
  }
  const adminUrl = REMOTE ? asRole(TARGET_URL as string, null, null) : url();
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  for (const [role, password] of [[APP_ROLE, appRolePassword], ...(REMOTE ? [[AUTH_ROLE, authRolePassword]] : [])] as [string, string][]) {
    await admin.query(`DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN
          CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS;
        END IF; END $$`);
    await admin.query(`ALTER ROLE ${role} PASSWORD '${password}'`);
  }
  await admin.end();
  if (!REMOTE) return { adminUrl, appUrl: url(APP_ROLE, appRolePassword), authUrl: null };
  if (POOLER_URL === undefined) throw new Error("SEED_POOLER_URL is required with SEED_TARGET_URL");
  return { adminUrl, appUrl: poolerUrlFor(APP_ROLE, appRolePassword), authUrl: poolerUrlFor(AUTH_ROLE, authRolePassword) };
}

/** Demo PDF layout data (DOC-REQ-060): RGI's SOP template form number and a confidentiality note (tenant config). */
/** Demo: form type (DOC-REQ-003) and external standards named in the Quality Manual §2.3 (DOC-REQ-070). */
/**
 * Change control (MGT), DEMO choices: the sources (brief M-05, QM p46) name the change types and the functions
 * (QA, Production, Regulatory, Engineering) but not who assesses which type or the action templates. The demo maps
 * author → initiator, checker → QA assessor, reviewer → Production assessor, approver → QA Head, controller → MGT admin.
 */
export const CHANGE_ROLES = [
  { key: "change_initiator", name: "Change initiator", permissions: ["mgt.change.raise"], user: "author@qms-demo.example" },
  { key: "qa_assessor", name: "QA impact assessor", permissions: ["mgt.change.assess"], user: "checker@qms-demo.example" },
  { key: "production_assessor", name: "Production impact assessor", permissions: ["mgt.change.assess"], user: "reviewer@qms-demo.example" },
  { key: "qa_head", name: "QA Head (change disposition)", permissions: ["mgt.change.approve"], user: "approver@qms-demo.example" },
  { key: "mgt_admin", name: "Change control administrator", permissions: ["mgt.admin"], user: "controller@qms-demo.example" },
  // Policy and objectives (MGT part 2), DEMO mapping: approver = top management, controller = Management Representative.
  { key: "top_management", name: "Top management (quality policy)", permissions: ["mgt.policy.approve"], user: "approver@qms-demo.example" },
  { key: "management_rep", name: "Management Representative (objectives)", permissions: ["mgt.objective.manage"], user: "controller@qms-demo.example" },
  // Organisation (MGT part 3), DEMO mapping: admin = HR/Admin, approver = QA Head (org approval), controller logs communication.
  { key: "org_admin", name: "HR/Admin (organisation)", permissions: ["mgt.org.manage", "mgt.comm.log"], user: "admin@qms-demo.example" },
  { key: "org_approver", name: "QA Head (organisation approval)", permissions: ["mgt.org.approve"], user: "approver@qms-demo.example" },
  { key: "comm_logger", name: "Communication log", permissions: ["mgt.comm.log"], user: "controller@qms-demo.example" },
  // Management review (MGT part 4), DEMO: controller = Management Representative prepares, approver = top management chairs.
  { key: "review_preparer", name: "Management review preparer (MR)", permissions: ["mgt.review.prepare"], user: "controller@qms-demo.example" },
  { key: "review_chair", name: "Management review chair (top management)", permissions: ["mgt.review.approve"], user: "approver@qms-demo.example" },
] as const;

/** Defines the demo change-control roles and gives them to the demo users (runs without a signed-in user). */
export async function setupChangeControlRoles(c: pg.ClientBase): Promise<void> {
  for (const r of CHANGE_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [r.user])).rows[0];
    if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: change control" });
  }
}

/** Installs change control with demo functions and the six change types of QM p46 (runs as the MGT admin). */
export async function setupChangeControl(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "cc", pattern: "RGI-CC-{SEQ}", padding: 3 });
  await installMgt(c, { numberingScheme: "cc" });
  await defineFunction(c, { key: "qa", name: "Quality Assurance", roleKey: "qa_assessor" });
  await defineFunction(c, { key: "production", name: "Production", roleKey: "production_assessor" });
  const docs = { kind: "document", title: "Revise affected documents" } as const;
  const train = { kind: "training", title: "Train affected staff" } as const;
  const validate = { kind: "validation", title: "Validate or requalify as needed" } as const;
  for (const [code, name, template] of [
    ["DESIGN", "Design change", [docs, train, validate]],
    ["ARTWORK", "Artwork change", [docs]],
    ["PROCESS", "Process change", [docs, train, validate]],
    ["TEST_METHOD", "Test method change", [docs, train, validate]],
    ["EQUIPMENT_LOCATION", "Equipment location change", [docs, validate]],
    ["FACILITY", "Facility change", [docs, train, validate]],
  ] as const) {
    await defineChangeType(c, { code, name, functions: ["qa", "production"], actionTemplate: [...template] });
  }
}

/**
 * Supplier quality (SUP), DEMO roles and values. The real ones are open questions: classes and their controls (Q-004),
 * evaluation weights and thresholds (Q-005, Q-041), outsourced processes (Q-013), who approves (Q-037). The criteria
 * are the five groups of RGI's SCM-007-F01 with the weights of its filled copy; no thresholds (the evaluator decides).
 */
export const SUPPLIER_ROLES = [
  { key: "sup_admin", name: "Supplier quality administrator", permissions: ["sup.admin"], user: "controller@qms-demo.example" },
  { key: "scm", name: "Purchase / SCM (suppliers)", permissions: ["sup.supplier.manage"], user: "author@qms-demo.example" },
  { key: "supplier_approver", name: "QA supplier approval", permissions: ["sup.supplier.approve"], user: "approver@qms-demo.example" },
  { key: "supplier_evaluator", name: "Supplier evaluator", permissions: ["sup.evaluate"], user: "checker@qms-demo.example" },
] as const;

export async function setupSupplierRoles(c: pg.ClientBase): Promise<void> {
  for (const r of SUPPLIER_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [r.user])).rows[0];
    if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: supplier quality" });
  }
}

/** Installs SUP with demo classes, scopes and criteria (runs as the SUP admin). */
export async function setupSuppliers(c: pg.ClientBase): Promise<void> {
  await installSup(c);
  await defineSupplierClass(c, { code: "A", name: "Critical (demo)", agreementRequired: true, evaluationIntervalMonths: 12, agreementReviewMonths: 12 });
  await defineSupplierClass(c, { code: "B", name: "Major (demo)", agreementRequired: false, evaluationIntervalMonths: 12, agreementReviewMonths: null });
  await defineSupplierClass(c, { code: "C", name: "Minor (demo)", agreementRequired: false, evaluationIntervalMonths: null, agreementReviewMonths: null });
  for (const [key, name, outsourced] of [
    ["packaging_material", "Medical-grade paper, film and packing material", false],
    ["eto_sterilization", "EtO sterilization", true],
    ["micro_testing", "Microbiology testing", true],
    ["stability_testing", "Stability studies", true],
    ["calibration", "Calibration", true],
    ["pest_control", "Pest control", true],
  ] as const) {
    await defineScope(c, { key, name, outsourced });
  }
  for (const [key, name, weight] of [["quality", "Quality", 70], ["timeliness", "Timeliness", 10], ["financial_terms", "Financial terms", 5], ["certifications", "Certifications", 10], ["goodwill", "Goodwill", 5]] as const) {
    await defineCriterion(c, { key, name, weight });
  }
}

/**
 * Nonconformance and CAPA (QEV), DEMO roles and values. The severity matrix and the effectiveness-check delay are open
 * (brief "severity/value matrix" without values; Q-023), so: Minor and Major dispositioned by QA, Critical by the QA
 * Head; CAPA mandatory for Major and Critical; no fixed delay (QA sets the check date).
 */
export const QUALITY_ROLES = [
  { key: "qev_admin", name: "Quality events administrator", permissions: ["qev.admin"], users: ["controller@qms-demo.example"] },
  { key: "qa_quality", name: "QA (NCR & CAPA)", permissions: ["qev.nc.evaluate", "qev.nc.disposition", "qev.nc.close", "qev.capa.raise", "qev.capa.verify"], users: ["checker@qms-demo.example"] },
  { key: "qa_head_quality", name: "QA Head (critical NCR, CAPA closure, audit programme)", permissions: ["qev.nc.disposition", "qev.nc.disposition.critical", "qev.capa.raise", "qev.capa.close", "qev.audit.manage"], users: ["approver@qms-demo.example"] },
  // Internal audit (QEV part 2), DEMO: the reviewer is a qualified internal auditor.
  { key: "internal_auditor", name: "Internal auditor (qualified)", permissions: ["qev.audit.perform"], users: ["reviewer@qms-demo.example"] },
  { key: "capa_owner", name: "CAPA owner", permissions: ["qev.capa.work"], users: ["author@qms-demo.example", "reviewer@qms-demo.example"] },
] as const;

/** Defines the demo quality roles; every active user may raise an NCR. */
export async function setupQualityRoles(c: pg.ClientBase): Promise<void> {
  await defineRole(c, { key: "nc_raiser", name: "May raise nonconformances", permissions: ["qev.nc.raise"] });
  for (const u of (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE status = 'active'`)).rows) {
    await assignRole(c, { userId: u.id, roleKey: "nc_raiser", reason: "Demo seed: everyone may raise an NCR" });
  }
  for (const r of QUALITY_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    for (const email of r.users) {
      const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [email])).rows[0];
      if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: NCR & CAPA" });
    }
  }
}

/** Installs QEV with numbering and demo severities (runs as the QEV admin). */
export async function setupQualityEvents(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "ncr", pattern: "RGI-NCR-{SEQ}", padding: 3 });
  await defineNumberingScheme(c, { key: "capa", pattern: "RGI-CAPA-{SEQ}", padding: 3 });
  await installQev(c, { ncScheme: "ncr", capaScheme: "capa", effectivenessDelayDays: null });
  await defineSeverity(c, { code: "MINOR", name: "Minor (demo)", dispositionPermission: "qev.nc.disposition", capaRequired: false });
  await defineSeverity(c, { code: "MAJOR", name: "Major (demo)", dispositionPermission: "qev.nc.disposition", capaRequired: true });
  await defineSeverity(c, { code: "CRITICAL", name: "Critical (demo)", dispositionPermission: "qev.nc.disposition.critical", capaRequired: true });
  await setupInternalAudit(c);
}

/** Enables internal audits with RGI-IA numbering (audit frequency Q-024 is not enforced). */
export async function setupInternalAudit(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "ia", pattern: "RGI-IA-{SEQ}", padding: 3 });
  await configureAudits(c, { auditScheme: "ia" });
}

/**
 * Complaints and regulatory reporting (CUS), DEMO roles and values. Screening questions, jurisdictions and deadlines
 * are open (Q-017; the brief only gives "e.g. 10/15/30 days"): the demo ones are marked "(demo)" and must be replaced
 * by regulatory affairs before real use.
 */
export const COMPLAINT_ROLES = [
  { key: "cus_admin", name: "Complaint handling administrator", permissions: ["cus.admin"], users: ["controller@qms-demo.example"] },
  { key: "customer_service", name: "Customer service (complaint logging)", permissions: ["cus.complaint.log"], users: ["author@qms-demo.example"] },
  { key: "qa_complaints", name: "QA (complaint investigation and closure)", permissions: ["cus.complaint.investigate", "cus.complaint.close"], users: ["checker@qms-demo.example"] },
  { key: "regulatory_affairs", name: "Regulatory affairs (reportability, reports)", permissions: ["cus.reportability.decide", "cus.report.submit"], users: ["approver@qms-demo.example"] },
  // Advisory notices / recall (CUS part 2), DEMO for Q-022: QA raises and follows up, the QA Head approves and issues.
  { key: "notice_coordinator", name: "Advisory notice coordinator", permissions: ["cus.notice.raise"], users: ["checker@qms-demo.example"] },
  { key: "notice_approver", name: "Advisory notice approver", permissions: ["cus.notice.approve"], users: ["approver@qms-demo.example"] },
] as const;

export async function setupComplaintRoles(c: pg.ClientBase): Promise<void> {
  for (const r of COMPLAINT_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    for (const email of r.users) {
      const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [email])).rows[0];
      if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: complaints" });
    }
  }
}

/** Installs CUS with RGI-CMP / RGI-VIG numbering and demo screening questions and report types (runs as the CUS admin). */
export async function setupComplaints(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "cmp", pattern: "RGI-CMP-{SEQ}", padding: 3 });
  await defineNumberingScheme(c, { key: "vig", pattern: "RGI-VIG-{SEQ}", padding: 3 });
  await installCus(c, { complaintScheme: "cmp", reportScheme: "vig" });
  await defineScreeningQuestion(c, { key: "harm", text: "Did or could the event lead to death or serious deterioration of health? (demo)", position: 1 });
  await defineScreeningQuestion(c, { key: "recurrence", text: "Could the malfunction recur and lead to harm? (demo)", position: 2 });
  await defineReportType(c, { key: "demo_serious", jurisdiction: "Demo authority", name: "Serious incident (demo)", deadlineDays: 15 });
  await defineReportType(c, { key: "demo_other", jurisdiction: "Demo authority", name: "Other reportable event (demo)", deadlineDays: 30 });
  await setupNotices(c);
}

/** Enables advisory notices / recall with RGI-AN numbering. */
export async function setupNotices(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "an", pattern: "RGI-AN-{SEQ}", padding: 3 });
  await configureNotices(c, { noticeScheme: "an" });
}

/** Enables management reviews with RGI-MRM numbering; no interval (Q-025: which meeting and how often is open). */
export async function setupManagementReview(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "mrm", pattern: "RGI-MRM-{SEQ}", padding: 3 });
  await configureReviews(c, { reviewScheme: "mrm", intervalMonths: null });
}

/** Equipment and calibration (EQP), DEMO roles; reminders 30/15/0 days from brief M-09; no equipment seeded. */
export const EQUIPMENT_ROLES = [
  { key: "eqp_admin", name: "Equipment administrator", permissions: ["eqp.admin"], users: ["controller@qms-demo.example"] },
  { key: "engineering", name: "Engineering / maintenance", permissions: ["eqp.equipment.manage", "eqp.maintain"], users: ["reviewer@qms-demo.example"] },
  { key: "metrology", name: "QC / metrology (calibration)", permissions: ["eqp.calibrate"], users: ["checker@qms-demo.example"] },
  { key: "qa_equipment", name: "QA (equipment impact assessment, excursion disposition)", permissions: ["eqp.impact.assess", "eqp.excursion.disposition"], users: ["approver@qms-demo.example"] },
  { key: "env_monitor", name: "Environment monitoring team", permissions: ["eqp.monitor"], users: ["reviewer@qms-demo.example"] },
] as const;

export async function setupEquipmentRoles(c: pg.ClientBase): Promise<void> {
  for (const r of EQUIPMENT_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    for (const email of r.users) {
      const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [email])).rows[0];
      if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: equipment" });
    }
  }
}

export async function setupEquipment(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "eq", pattern: "RGI-EQ-{SEQ}", padding: 3 });
  await installEqp(c, { scheme: "eq", reminderDays: [30, 15, 0] });
  await setupEnvironment(c);
}

/**
 * Demo cleanroom for environment monitoring. Parameters and limits are Q-029 and marked "(demo)"; the particle action
 * limit is the ISO 14644-1 class 7 limit for ≥0.5 µm particles.
 */
export async function setupEnvironment(c: pg.ClientBase): Promise<void> {
  await defineArea(c, { key: "cleanroom_1", name: "Cleanroom 1 — reels and pouches", classification: "ISO 7", checklist: ["Gowned per gowning SOP", "No illness or open wounds", "No jewellery or cosmetics"] });
  const p = (key: string, name: string, unit: string, alertLow: number | null, alertHigh: number | null, actionLow: number | null, actionHigh: number | null) =>
    defineParameter(c, { key, areaKey: "cleanroom_1", name, unit, alertLow, alertHigh, actionLow, actionHigh });
  await p("cr1_temp", "Temperature (demo limits)", "°C", 18, 24, 16, 26);
  await p("cr1_rh", "Relative humidity (demo limits)", "%", 35, 60, 30, 65);
  await p("cr1_dp", "Differential pressure (demo limits)", "Pa", 12, null, 10, null);
  await p("cr1_particles", "Particles ≥0.5 µm (alert demo)", "/m³", null, 300000, null, 352000);
}

/** Validation (VAL), DEMO roles; nothing registered (which processes and software are in scope is Q-012 / Q-014). */
export const VALIDATION_ROLES = [
  { key: "val_admin", name: "Validation administrator", permissions: ["val.admin"], users: ["controller@qms-demo.example"] },
  { key: "validation_engineer", name: "Validation / engineering", permissions: ["val.manage", "val.execute"], users: ["reviewer@qms-demo.example"] },
  { key: "validation_approver", name: "QA (validation approval)", permissions: ["val.approve"], users: ["approver@qms-demo.example"] },
] as const;

export async function setupValidationRoles(c: pg.ClientBase): Promise<void> {
  for (const r of VALIDATION_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    for (const email of r.users) {
      const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [email])).rows[0];
      if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: validation" });
    }
  }
}

export async function setupValidation(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "vp", pattern: "RGI-VP-{SEQ}", padding: 3 });
  await installVal(c, { scheme: "vp", reminderDays: [30, 15, 0] });
}

/**
 * Production (OPS), DEMO roles and a demo product. Route steps and limits are illustrative and marked "(demo)": RGI's
 * real routes, parameters and acceptance criteria come from its job cards and validation reports.
 */
export const PRODUCTION_ROLES = [
  { key: "ops_admin", name: "Production administrator", permissions: ["ops.admin"], users: ["controller@qms-demo.example"] },
  { key: "production", name: "Production (open, record)", permissions: ["ops.batch.open", "ops.batch.record", "ops.dispatch"], users: ["author@qms-demo.example"] },
  { key: "qa_release", name: "QA (deviations, batch release)", permissions: ["ops.deviation.resolve", "ops.release"], users: ["approver@qms-demo.example"] },
] as const;

export async function setupProductionRoles(c: pg.ClientBase): Promise<void> {
  for (const r of PRODUCTION_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    for (const email of r.users) {
      const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [email])).rows[0];
      if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: production" });
    }
  }
}

/**
 * Design control (DDV), DEMO roles. Whether design control applies at all is Q-009; the demo enables it so it can be
 * tried. author = project manager, checker = reviewer, approver = approves plans, inputs, outputs and completion.
 */
export const DESIGN_ROLES = [
  { key: "ddv_admin", name: "Design control administrator", permissions: ["ddv.admin"], users: ["controller@qms-demo.example"] },
  { key: "design_manager", name: "Design project manager", permissions: ["ddv.manage"], users: ["author@qms-demo.example"] },
  { key: "design_review", name: "Design reviewer (reviews, V&V)", permissions: ["ddv.review"], users: ["checker@qms-demo.example"] },
  { key: "design_approver", name: "Design approver", permissions: ["ddv.approve"], users: ["approver@qms-demo.example"] },
] as const;

export async function setupDesignRoles(c: pg.ClientBase): Promise<void> {
  for (const r of DESIGN_ROLES) {
    await defineRole(c, { key: r.key, name: r.name, permissions: [...r.permissions] });
    for (const email of r.users) {
      const user = (await c.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE email = $1`, [email])).rows[0];
      if (user !== undefined) await assignRole(c, { userId: user.id, roleKey: r.key, reason: "Demo seed: design control" });
    }
  }
}

export async function setupDesign(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "design_project", pattern: "RGI-DP-{SEQ}", padding: 3 });
  await installDdv(c, { scheme: "design_project" });
}

export async function setupProduction(c: pg.ClientBase): Promise<void> {
  await defineNumberingScheme(c, { key: "lot", pattern: "RGI-LOT-{SEQ}", padding: 4 });
  await installOps(c, { scheme: "lot" });
  await defineProduct(c, { code: "POUCH-100X200", name: "Sterilization pouch 100x200 mm" });
  await defineRoute(c, {
    productCode: "POUCH-100X200",
    steps: [
      { key: "sealing", name: "Heat sealing (demo limits)", kind: "operation", parameters: [{ name: "Seal temperature", unit: "°C", min: 165, max: 175 }, { name: "Dwell time", unit: "s", min: 1, max: 1.5 }], equipmentRequired: true },
      { key: "seal_strength", name: "Seal strength check (demo limit)", kind: "check", parameters: [{ name: "Seal strength", unit: "N/15 mm", min: 1.5, max: null }], equipmentRequired: true },
    ],
  });
}

export async function setupFormsAndExternal(c: pg.ClientBase, ownerUserId: string): Promise<void> {
  await defineDocumentType(c, { code: "FORM", name: "Form template", numberingScheme: "form", formNumbering: true, usesDepartment: false, authoringMode: "file", reviewIntervalMonths: 24 });
  for (const [identifier, title, edition] of [
    ["ISO 11607-1", "Packaging for terminally sterilized medical devices — Part 1: materials, sterile barrier systems and packaging systems", "2019"],
    ["EN 868-5", "Packaging for terminally sterilized medical devices — Part 5: sealable pouches and reels", "2018"],
    ["ISO 11140-1", "Sterilization of health care products — Chemical indicators — Part 1", "2014"],
  ] as const) {
    await registerExternalDocument(c, { identifier, title, edition, source: identifier.split(" ")[0] as string, ownerUserId, distribution: "QA, Production", checkIntervalMonths: 12, lastChecked: "2026-01-15" });
  }
}

export async function setupLayout(c: pg.ClientBase): Promise<void> {
  // Demo pick for Q-059: confirm "read and understood" unless the revision needs training (training replaces it).
  await configureReadAcknowledgement(c, { mode: "when_no_training" });
  await configureLayout(c, {
    companyName: "Reach Global India Pvt. Ltd. (demo)",
    confidentialityNote: "Confidential: property of the company. Do not copy or distribute without approval.",
    formNumbers: { SOP: "RGI-SOP-QA-001-F01-00" },
  });
}

/**
 * Demo training rules. Q-001 (pass mark, retakes) and Q-040 (training before/after effectivity) are open with the
 * Head of Quality: these are demo picks, not defaults. Effectivity is not blocked so the demo flow stays short.
 */
export async function setupTraining(c: pg.ClientBase): Promise<void> {
  await installPeo(c);
  await configureTraining(c, { assignOn: "approved", effectivityRequiresTraining: false, passMarkPercent: 80, maxAttempts: 3, dueDays: 14, reminderDays: [7, 1, 0] });
  await setMatrixRule(c, { documentTypeCode: "SOP", department: "*", roleKeys: ["staff"] });
}

/** The roles every company starts with for documents and training; module roles come from the setup*Roles functions. */
export async function defineBaseRoles(c: pg.ClientBase): Promise<void> {
  await defineRole(c, { key: "author", name: "Author", permissions: ["doc.document.create", "doc.revision.author"] });
  await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check"] });
  await defineRole(c, { key: "approver", name: "Approver", permissions: ["doc.revision.approve", "doc.revision.view_superseded"] });
  await defineRole(c, { key: "doc_admin", name: "Document controller", permissions: ["doc.admin", "doc.revision.view_superseded"] });
  await defineRole(c, { key: "admin", name: "Administrator", permissions: ["kernel.user.admin"] });
  await defineRole(c, { key: "reviewer", name: "Periodic reviewer", permissions: ["doc.revision.review"] });
  await defineRole(c, { key: "trainer", name: "Trainer", permissions: ["peo.assessment.author", "peo.training.verify"] });
  await defineRole(c, { key: "training_admin", name: "Training administrator", permissions: ["peo.admin"] });
  // Training matrix role: everyone is trained on every SOP in this demo (Q-060 decides the real matrix).
  await defineRole(c, { key: "staff", name: "Staff (trained on SOPs)", permissions: [] });
}

/** Everything a company needs configured (document types, numbering, training, every module); run as a document controller. */
export async function provisionSettings(c: pg.ClientBase, controllerId: string): Promise<void> {
  // Demo choice for Q-036 (open question for each tenant): no-change periodic revisions require training.
  await installDoc(c, { periodicNoChangeRequiresTraining: true });
  // Demo choice for Q-036: RGI practice (new "No change, periodic revision" revision); reminders 30/15/0 days.
  await configurePeriodicReview(c, { noChangeMode: "new_revision", reminderDays: [30, 15, 0], escalateAfterDays: 7, escalateToPermission: "doc.admin" });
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
  await setupTraining(c);
  await setupLayout(c);
  await setupFormsAndExternal(c, controllerId);
  await setupChangeControl(c);
  await setupManagementReview(c);
  await setupSuppliers(c);
  await setupQualityEvents(c);
  await setupComplaints(c);
  await setupEquipment(c);
  await setupValidation(c);
  await setupProduction(c);
  await setupDesign(c);
}

async function main(): Promise<void> {
  const appRolePassword = randomBytes(24).toString("base64url");
  const authRolePassword = randomBytes(24).toString("base64url");
  const { adminUrl, appUrl: runtimeAppUrl, authUrl } = await prepareDatabase(appRolePassword, authRolePassword);

  const admin = new pg.Pool({ connectionString: adminUrl });
  for (const dir of [KERNEL_MIGRATIONS_DIR, docManifest.migrationsDir, peoManifest.migrationsDir, mgtManifest.migrationsDir, supManifest.migrationsDir, qevManifest.migrationsDir, cusManifest.migrationsDir, eqpManifest.migrationsDir, valManifest.migrationsDir, opsManifest.migrationsDir, ddvManifest.migrationsDir, AUTH_MIGRATIONS]) {
    for (const name of await runMigrations(admin, dir)) console.log(`migrated ${name}`);
  }
  await admin.query(`GRANT qms_app_role TO ${APP_ROLE}`);
  if (REMOTE) {
    await admin.query(`GRANT qms_app_role TO ${AUTH_ROLE}`);
    await admin.query(`ALTER ROLE ${AUTH_ROLE} SET search_path = qms_auth`);
  }
  const existing = await admin.query(`SELECT count(*)::int AS n FROM platform.tenant`);
  if ((existing.rows as [{ n: number }])[0].n > 0) throw new Error("This database already has a tenant; the seed only fills an empty database.");
  const tenant = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES ('Reach Global India (demo)') RETURNING id`);
  const tenantId = (tenant.rows as [{ id: string }])[0].id;
  await admin.end();

  // Seeding itself uses a direct connection (session features), the deployed app uses the pooler URLs.
  const appUrl = REMOTE ? asRole(adminUrl, APP_ROLE, appRolePassword) : runtimeAppUrl;
  const app = new pg.Pool({ connectionString: appUrl });
  const ids = await withTenant(app, { tenantId }, async (c) => {
    await defineBaseRoles(c);
    // Training matrix role: everyone is trained on every SOP in this demo (Q-060 decides the real matrix).
    const out: Record<string, string> = {};
    for (const u of USERS) {
      const userId = await createUser(c, { email: u.email, displayName: u.name });
      await assignRole(c, { userId, roleKey: u.role, reason: "Demo seed" });
      await assignRole(c, { userId, roleKey: "staff", reason: "Demo seed" });
      out[u.role] = userId;
    }
    await assignRole(c, { userId: out.doc_admin as string, roleKey: "training_admin", reason: "Demo seed" });
    await setupChangeControlRoles(c);
    await setupSupplierRoles(c);
    await setupQualityRoles(c);
    await setupComplaintRoles(c);
    await setupEquipmentRoles(c);
    await setupValidationRoles(c);
    await setupProductionRoles(c);
    await setupDesignRoles(c);
    return out;
  });
  const controllerId = ids.doc_admin;
  if (controllerId === undefined) throw new Error("controller user was not created");

  const passwords = Object.fromEntries(USERS.map((u) => [u.email, strongPassword()]));
  // Remote: the auth login role carries search_path=qms_auth (pooler-safe); local: per-connection option.
  const authPool = REMOTE ? createAuthPool(asRole(adminUrl, AUTH_ROLE, authRolePassword), "role") : createAuthPool(appUrl);
  const auth = createAuth({ authPool, secret: randomBytes(32).toString("base64url"), baseURL: APP_URL, plugins: [], allowSignUp: true });
  for (const u of USERS) await auth.api.signUpEmail({ body: { email: u.email, password: passwords[u.email] as string, name: u.name } });
  await authPool.end();

  await withTenant(app, { tenantId, userId: controllerId }, async (c) => {
    await provisionSettings(c, controllerId);
  });
  await app.end();

  const env = [
    `# Written by scripts/seed.ts (${REMOTE ? "remote demo: copy to Vercel env vars" : "local demo"}). Secrets: never commit.`,
    `DATABASE_URL=${runtimeAppUrl}`,
    ...(authUrl ? [`AUTH_DATABASE_URL=${authUrl}`] : []),
    `QMS_TENANT_ID=${tenantId}`,
    `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`,
    `BETTER_AUTH_URL=${APP_URL}`,
    "",
  ].join("\n");
  writeFileSync(new URL(process.env.SEED_ENV_OUT ?? (REMOTE ? "../.env.deploy.local" : "../.env.local"), import.meta.url), env, { mode: 0o600 });
  const credentials = [
    `QMS demo (${REMOTE ? APP_URL : "local"}) — tenant "Reach Global India (demo)"`,
    "",
    ...USERS.map((u) => `${u.name.padEnd(16)} ${u.email.padEnd(28)} ${passwords[u.email]}   ${u.does}`),
    "",
  ].join("\n");
  writeFileSync(new URL(process.env.SEED_CREDENTIALS_OUT ?? "../.demo-credentials.local", import.meta.url), credentials, { mode: 0o600 });
  console.log(`\nDemo tenant ${tenantId} ready (${REMOTE ? "remote" : "local"}). Credentials written to apps/web/.demo-credentials.local`);
}

if (process.argv[1]?.endsWith("seed.ts")) await main();
