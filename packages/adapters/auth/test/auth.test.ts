import { createUser, setUserStatus, withTenant } from "@qms/kernel";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { inject } from "vitest";
import { createAuth, createAuthPool } from "../src/auth";
import { resolveAppUser } from "../src/app-user";
import { passwordVerifier } from "../src/verifier";

const authPool = createAuthPool(inject("appUrl"));
const app = new pg.Pool({ connectionString: inject("appUrl") });
const admin = new pg.Pool({ connectionString: inject("adminUrl") });
afterAll(async () => {
  await Promise.all([authPool.end(), app.end(), admin.end()]);
});

const auth = createAuth({ authPool, secret: "test-secret-0123456789-0123456789-abcdef", baseURL: "http://localhost:3000", plugins: [], allowSignUp: true });

describe('@req("AUTH-REQ-001") e-mail and password sign-in with data in our own database', () => {
  it("signs up and signs in, stores identity in the qms_auth schema, and refuses a wrong password", async () => {
    const signedUp = await auth.api.signUpEmail({ body: { email: "QA.Head@RGI.example", password: "correct horse battery", name: "QA Head" } });
    expect(signedUp.user.email).toBe("qa.head@rgi.example");
    const signedIn = await auth.api.signInEmail({ body: { email: "qa.head@rgi.example", password: "correct horse battery" } });
    expect(signedIn.user.id).toBe(signedUp.user.id);
    await expect(auth.api.signInEmail({ body: { email: "qa.head@rgi.example", password: "wrong password!!" } })).rejects.toThrow();
    const { rows } = await admin.query(
      `SELECT a."providerId", a.password LIKE '%:%' AS hashed FROM qms_auth.account a JOIN qms_auth."user" u ON u.id = a."userId" WHERE u.email = $1`,
      ["qa.head@rgi.example"],
    );
    expect(rows).toEqual([{ providerId: "credential", hashed: true }]);
    const publicTables = await admin.query(`SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user'`);
    expect(publicTables.rows).toHaveLength(0);
  });
});

describe('@req("AUTH-REQ-002") CredentialVerifier re-checks the password', () => {
  it("accepts the right password, refuses a wrong one and unknown users", async () => {
    await auth.api.signUpEmail({ body: { email: "approver@rgi.example", password: "approve me please", name: "Approver" } });
    expect(await passwordVerifier(authPool, "Approver@RGI.example").verify("any", { password: "approve me please" })).toEqual({
      ok: true,
      method: "password",
    });
    expect(await passwordVerifier(authPool, "approver@rgi.example").verify("any", { password: "nope nope nope" })).toEqual({
      ok: false,
      method: "password",
    });
    expect(await passwordVerifier(authPool, "ghost@rgi.example").verify("any", { password: "approve me please" })).toEqual({
      ok: false,
      method: "password",
    });
  });
});

describe('@req("AUTH-REQ-003") identity is mapped to the tenant user', () => {
  it("finds the active tenant user by e-mail ignoring case, and nobody for unknown or disabled users", async () => {
    const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES ('auth-test') RETURNING id`);
    const tenantId = rows[0]!.id;
    const userId = await withTenant(app, { tenantId }, (c) => createUser(c, { email: "checker@rgi.example", displayName: "Checker" }));
    expect(await resolveAppUser(app, tenantId, "CHECKER@rgi.example")).toEqual({ userId, displayName: "Checker" });
    expect(await resolveAppUser(app, tenantId, "nobody@rgi.example")).toBeNull();
    await withTenant(app, { tenantId }, (c) => setUserStatus(c, { userId, status: "disabled", reason: "Left" }));
    expect(await resolveAppUser(app, tenantId, "checker@rgi.example")).toBeNull();
  });
});

describe('@req("AUTH-REQ-004") sign-up can be closed', () => {
  it("refuses sign-up when closed, while existing users still sign in", async () => {
    await auth.api.signUpEmail({ body: { email: "existing@rgi.example", password: "existing password", name: "Existing" } });
    const closed = createAuth({ authPool, secret: "test-secret-0123456789-0123456789-abcdef", baseURL: "http://localhost:3000", plugins: [], allowSignUp: false });
    await expect(closed.api.signUpEmail({ body: { email: "stranger@rgi.example", password: "stranger password", name: "Stranger" } })).rejects.toThrow();
    const signedIn = await closed.api.signInEmail({ body: { email: "existing@rgi.example", password: "existing password" } });
    expect(signedIn.user.email).toBe("existing@rgi.example");
  });
});

describe('@req("AUTH-REQ-005") works when the auth schema is set on the login role', () => {
  it("uses the role's search_path instead of a connection option", async () => {
    await admin.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qms_auth_role_test') THEN
        CREATE ROLE qms_auth_role_test LOGIN PASSWORD 'qms_auth_role_test' NOBYPASSRLS;
      END IF; END $$`);
    await admin.query(`GRANT qms_app_role TO qms_auth_role_test`);
    await admin.query(`ALTER ROLE qms_auth_role_test IN DATABASE qms_auth_test SET search_path = qms_auth, public`);
    const u = new URL(inject("appUrl"));
    u.username = "qms_auth_role_test";
    u.password = "qms_auth_role_test";
    const rolePool = createAuthPool(u.toString(), "role");
    try {
      const { rows } = await rolePool.query<{ path: string }>(`SELECT current_setting('search_path') AS path`);
      expect(rows[0]!.path).toBe("qms_auth, public"); // the role setting, not a connection override
      const viaRole = createAuth({ authPool: rolePool, secret: "test-secret-0123456789-0123456789-abcdef", baseURL: "http://localhost:3000", plugins: [], allowSignUp: false });
      const signedIn = await viaRole.api.signInEmail({ body: { email: "existing@rgi.example", password: "existing password" } });
      expect(signedIn.user.email).toBe("existing@rgi.example");
    } finally {
      await rolePool.end();
    }
  });
});
