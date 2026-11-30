import { createAuth, createAuthPool, passwordVerifier, resolveAppUser } from "@qms/auth";
import { GateRegistry, withTenant } from "@qms/kernel";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import pg from "pg";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}: run "pnpm --filter @qms/web seed" to create .env.local`);
  return value;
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
  return { appPool, authPool, auth, tenantId: env("QMS_TENANT_ID"), gates: new GateRegistry() };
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

/** Signed-in tenant user, or a redirect to /login. */
export async function currentUser(): Promise<CurrentUser> {
  const { auth, appPool, tenantId } = qms();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const appUser = await resolveAppUser(appPool, tenantId, session.user.email);
  if (!appUser) redirect("/login?error=" + encodeURIComponent("Your account has no access to this tenant."));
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
