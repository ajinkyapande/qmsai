import { appendFileSync } from "node:fs";
import { createAuth, createAuthPool, createUserAdmin, passwordVerifier, resolveAppUser, type UserMail } from "@qms/auth";
import { composeEmail, consoleSender, notifierFor, resendSender, type SendEmail } from "@qms/email";
import { storeApprovedPdf } from "@qms/doc";
import { deliverNotifications, dispatchEvents, GateRegistry, withTenant, type FileStore, type Subscriber } from "@qms/kernel";
import { supabaseFileStore } from "@qms/storage";
import { localFileStore } from "./local-files";
import { mgtSubscriber, registerMgtGates } from "@qms/mgt";
import { registerSupGates } from "@qms/sup";
import { registerQevGates } from "@qms/qev";
import { registerCusGates } from "@qms/cus";
import { registerEqpGates } from "@qms/eqp";
import { registerValGates } from "@qms/val";
import { registerDdvGates } from "@qms/ddv";
import { registerOpsGates } from "@qms/ops";
import { peoSubscriber, registerPeoGates } from "@qms/peo";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import pg from "pg";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}: run "pnpm --filter @qms/web seed" to create .env.local`);
  return value;
}

/**
 * Resend when RESEND_API_KEY and EMAIL_FROM are set (EMAIL-REQ-001); otherwise mails are printed, and in local
 * development also appended to apps/web/.mail-outbox.local (git-ignored) so the smoke test can follow invitation links.
 */
function mailSender(): SendEmail {
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) return resendSender({ apiKey, from: env("EMAIL_FROM") });
  const local = process.env.NODE_ENV !== "production";
  return consoleSender((line) => {
    console.log(line);
    if (local) appendFileSync(".mail-outbox.local", `${JSON.stringify({ at: new Date().toISOString(), mail: line })}\n`);
  });
}

/** Supabase Storage (private bucket) when configured; otherwise a local folder for development. */
export const FILES_BUCKET = "qms-files";
function fileStore(): FileStore {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && serviceKey ? supabaseFileStore({ url, serviceKey, bucket: FILES_BUCKET }) : localFileStore();
}

/** Wording of invitation and password-reset mails (only a link; no record content). */
function userMail(m: UserMail) {
  return m.kind === "invitation"
    ? composeEmail(m.to, "You are invited to the QMS", `Hello ${m.name}, ${m.invitedBy} has invited you to the QMS. Choose your password with this link (valid 72 hours).`, "Set my password", m.url)
    : composeEmail(m.to, "Reset your QMS password", `Hello ${m.name}, use this link within one hour to choose a new password. If you did not ask for it, ignore this mail.`, "Choose a new password", m.url);
}

const globals = globalThis as unknown as { qms?: ReturnType<typeof create> };

function create() {
  const appPool = new pg.Pool({ connectionString: env("DATABASE_URL"), max: 5 });
  // Behind a transaction pooler (Vercel + Supabase) the auth login role carries search_path=qms_auth itself.
  const authUrl = process.env.AUTH_DATABASE_URL;
  const authPool = authUrl ? createAuthPool(authUrl, "role") : createAuthPool(env("DATABASE_URL"));
  const auth = createAuth({
    authPool,
    secret: env("BETTER_AUTH_SECRET"),
    baseURL: env("BETTER_AUTH_URL"),
    plugins: [nextCookies()],
    allowSignUp: false, // only provisioned users (AUTH-REQ-004)
  });
  const gates = new GateRegistry();
  registerPeoGates(gates); // PEO answers doc.revision.make_effective (QM p47, per tenant setting)
  registerMgtGates(gates); // MGT-REQ-004, 007: assessments before approval, actions before closure
  registerSupGates(gates); // SUP-REQ-004: class and required quality agreement before approval
  registerQevGates(gates); // QEV-REQ-005, 007, 008: NCR closure, CAPA plan, implementation, check date
  registerCusGates(gates); // CUS-REQ-006: complaint closure after decision, reports and response
  registerEqpGates(gates); // EQP-REQ-007: return to service after calibration and impact assessment
  registerValGates(gates); // VAL-REQ-004: approval only with passing required stages
  registerDdvGates(gates); // DDV-REQ-010: a design project completes only with a whole design file
  registerOpsGates(gates); // OPS-REQ-006: release only with resolved deviations and no lot hold
  const tenantId = env("QMS_TENANT_ID");
  const baseURL = env("BETTER_AUTH_URL");
  const send = mailSender();
  const users = createUserAdmin({
    appPool,
    tenantId,
    authPool,
    secret: env("BETTER_AUTH_SECRET"),
    baseURL,
    sendMail: (m) => send(userMail(m)),
  });
  return {
    appPool,
    authPool,
    auth,
    tenantId,
    gates,
    users,
    notifier: notifierFor(send, baseURL),
    mailMode: process.env.RESEND_API_KEY ? "resend" : "console",
    files: fileStore(),
  };
}

/** One set of pools per server process (dev hot reload keeps them on globalThis). */
export function qms() {
  globals.qms ??= create();
  return globals.qms;
}

export interface CurrentUser {
  userId: string;
  displayName: string;
  email: string;
}

/**
 * Signed-in tenant user, or a redirect to /login. A user who still has a temporary password is sent to /change-password
 * from every page and action until they choose their own (AUTH-REQ-011); only that page asks to be let through.
 */
export async function currentUser(options: { allowTemporaryPassword?: boolean } = {}): Promise<CurrentUser> {
  const { auth, appPool, tenantId, users } = qms();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const appUser = await resolveAppUser(appPool, tenantId, session.user.email);
  if (!appUser) redirect("/login?error=" + encodeURIComponent("Your account has no access to this tenant."));
  if (!options.allowTemporaryPassword && (await users.mustChangePassword(session.user.email))) redirect("/change-password");
  return { ...appUser, email: session.user.email };
}

/** Runs fn in a tenant transaction as the signed-in user. */
export async function asUser<T>(user: CurrentUser, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const { appPool, tenantId } = qms();
  return withTenant(appPool, { tenantId, userId: user.userId }, fn);
}

export function verifierFor(user: CurrentUser) {
  return passwordVerifier(qms().authPool, user.email);
}

/** Subscribers of the event bus in this app (plugins talk through events, CLAUDE.md rule 2). */
const pdfSubscriber: Subscriber = {
  name: "doc.pdf",
  types: ["doc.revision.approved"],
  // DOC-REQ-061: render and store the approved PDF once; retried by the dispatcher if it fails.
  async handle(_client, event) {
    const { appPool, tenantId, files } = qms();
    await storeApprovedPdf(appPool, tenantId, files, (event.payload as { revisionId: string }).revisionId);
  },
};
export const SUBSCRIBERS = [peoSubscriber, pdfSubscriber, mgtSubscriber];

/**
 * Delivers pending domain events right after an action, so e.g. training appears at once. The daily cron delivers
 * whatever is left (a failure here never undoes the committed action).
 */
export async function deliverEvents(): Promise<void> {
  const { appPool, tenantId } = qms();
  try {
    await dispatchEvents(appPool, tenantId, SUBSCRIBERS);
  } catch (e) {
    console.error("event delivery failed; the daily job retries", e);
  }
}

/** Sends queued notifications by e-mail; failures stay queued for the daily job (KER-REQ-176). */
export async function deliverMail(): Promise<void> {
  const { appPool, tenantId, notifier } = qms();
  try {
    await deliverNotifications(appPool, tenantId, notifier);
  } catch (e) {
    console.error("mail delivery failed; the daily job retries", e);
  }
}

/** After an action: deliver events (which may add notifications), then mail the notifications. */
export async function afterAction(): Promise<void> {
  await deliverEvents();
  await deliverMail();
}
