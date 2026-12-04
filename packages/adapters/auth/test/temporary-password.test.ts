import { assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import pg from "pg";
import { afterAll, describe, expect, inject, it } from "vitest";
import { createAuth, createAuthPool } from "../src/auth";
import { createUserAdmin, generateTemporaryPassword } from "../src/users";

const authPool = createAuthPool(inject("appUrl"));
const app = new pg.Pool({ connectionString: inject("appUrl") });
const admin = new pg.Pool({ connectionString: inject("adminUrl") });
afterAll(async () => {
  await Promise.all([authPool.end(), app.end(), admin.end()]);
});

const SECRET = "test-secret-0123456789-0123456789-abcdef";
const BASE = "http://localhost:3000";
const signInAuth = createAuth({ authPool, secret: SECRET, baseURL: BASE, plugins: [], allowSignUp: false });
const signIn = (email: string, password: string) => signInAuth.api.signInEmail({ body: { email, password } });

let n = 0;
async function setup() {
  n += 1;
  const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES ($1) RETURNING id`, [`temp-${n}-${Date.now()}`]);
  const tenantId = rows[0]!.id;
  const ids = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "admin", name: "Administrator", permissions: ["kernel.user.admin"] });
    await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check"] });
    const adminId = await createUser(c, { email: `tadmin${n}@x.example`, displayName: "Adi Admin" });
    await assignRole(c, { userId: adminId, roleKey: "admin", reason: "setup" });
    const plain = await createUser(c, { email: `tplain${n}@x.example`, displayName: "Plain" });
    return { adminId, plain };
  });
  const users = createUserAdmin({ appPool: app, tenantId, authPool, secret: SECRET, baseURL: BASE, sendMail: async () => undefined });
  return { tenantId, ...ids, users };
}

describe('@req("AUTH-REQ-010") the admin creates a user with a temporary password', () => {
  it("generates readable passwords of at least 12 characters", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const p = generateTemporaryPassword();
      expect(p).toMatch(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/);
      seen.add(p);
    }
    expect(seen.size).toBe(50);
  });

  it("creates the user with roles and a generated password, returns it once, and the user can sign in with it", async () => {
    const s = await setup();
    const email = `Temp.User${n}@X.example`;
    const created = await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Tina Temp", roleKeys: ["checker"] });
    expect(created.temporaryPassword).toMatch(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/);
    const listed = (await s.users.listUsers(s.adminId)).find((u) => u.userId === created.userId);
    expect(listed).toMatchObject({ displayName: "Tina Temp", status: "active", roleKeys: ["checker"], mustChangePassword: true });
    expect((await signIn(email.toLowerCase(), created.temporaryPassword)).user.name).toBe("Tina Temp");
    // Only the hash is stored.
    const stored = await authPool.query<{ password: string }>(`SELECT a.password FROM qms_auth.account a JOIN qms_auth."user" u ON u.id = a."userId" WHERE lower(u.email) = lower($1)`, [email]);
    expect(stored.rows[0]?.password).not.toContain(created.temporaryPassword);
  });

  it("uses the password the administrator types, and refuses short ones, duplicates, unknown roles and non-administrators", async () => {
    const s = await setup();
    const typed = await s.users.createWithTemporaryPassword(s.adminId, { email: `typed${n}@x.example`, name: "Typed", roleKeys: [], temporaryPassword: "Welcome-to-QMS-2027" });
    expect(typed.temporaryPassword).toBe("Welcome-to-QMS-2027");
    expect((await signIn(`typed${n}@x.example`, "Welcome-to-QMS-2027")).user.email).toBe(`typed${n}@x.example`);
    await expect(s.users.createWithTemporaryPassword(s.adminId, { email: `short${n}@x.example`, name: "Short", roleKeys: [], temporaryPassword: "short" })).rejects.toThrow(/at least 12 characters/);
    await expect(s.users.createWithTemporaryPassword(s.adminId, { email: `typed${n}@x.example`, name: "Again", roleKeys: [] })).rejects.toThrow(/already exists/);
    await expect(s.users.createWithTemporaryPassword(s.adminId, { email: `role${n}@x.example`, name: "Role", roleKeys: ["nope"] })).rejects.toThrow(/unknown role: nope/);
    await expect(s.users.createWithTemporaryPassword(s.adminId, { email: `blank${n}@x.example`, name: "  ", roleKeys: [] })).rejects.toThrow(/name is required/);
    await expect(s.users.createWithTemporaryPassword(s.plain, { email: `x${n}@x.example`, name: "X", roleKeys: [] })).rejects.toThrow(/permission denied/);
  });

  it("reuses an existing login record for the same e-mail instead of failing", async () => {
    const s = await setup();
    const email = `orphan${n}@x.example`;
    await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Orphan", roleKeys: [], temporaryPassword: "first-temporary-pass" });
    // The tenant user is removed (as after a wipe) but the login record stays; creating again must still work.
    await admin.query(`DELETE FROM kernel.user_role WHERE user_id IN (SELECT id FROM kernel.app_user WHERE email = $1)`, [email]);
    await admin.query(`UPDATE kernel.app_user SET email = $2 WHERE email = $1`, [email, `old-${email}`]);
    const again = await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Orphan Again", roleKeys: [], temporaryPassword: "second-temporary-pass" });
    expect(again.temporaryPassword).toBe("second-temporary-pass");
    await expect(signIn(email, "first-temporary-pass")).rejects.toThrow();
    expect((await signIn(email, "second-temporary-pass")).user.email).toBe(email);
  });
});

describe('@req("AUTH-REQ-011") the first sign-in needs a new password', () => {
  it("flags the user until the flag is cleared, and an unknown e-mail is not flagged", async () => {
    const s = await setup();
    const email = `first${n}@x.example`;
    await s.users.createWithTemporaryPassword(s.adminId, { email, name: "First", roleKeys: [] });
    expect(await s.users.mustChangePassword(email.toUpperCase())).toBe(true);
    await s.users.clearMustChangePassword(email);
    expect(await s.users.mustChangePassword(email)).toBe(false);
    expect(await s.users.mustChangePassword(`nobody${n}@x.example`)).toBe(false);
    expect((await s.users.listUsers(s.adminId)).find((u) => u.email === email)?.mustChangePassword).toBe(false);
  });

  it("an invited user who chooses their own password through the link is not flagged", async () => {
    const s = await setup();
    const mails: string[] = [];
    const users = createUserAdmin({ appPool: app, tenantId: s.tenantId, authPool, secret: SECRET, baseURL: BASE, sendMail: async (m) => void mails.push(m.url) });
    await users.inviteUser(s.adminId, { email: `invited${n}@x.example`, name: "Invited", roleKeys: [] });
    expect(await users.mustChangePassword(`invited${n}@x.example`)).toBe(false);
  });
});

describe('@req("AUTH-REQ-012") the admin issues a new temporary password', () => {
  it("replaces the password, ends sessions, requires the change again, and is audited", async () => {
    const s = await setup();
    const email = `lock${n}@x.example`;
    const created = await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Locked", roleKeys: [], temporaryPassword: "original-temporary-1" });
    await signIn(email, created.temporaryPassword);
    await s.users.clearMustChangePassword(email);
    expect((await authPool.query(`SELECT 1 FROM qms_auth.session s JOIN qms_auth."user" u ON u.id = s."userId" WHERE u.email = $1`, [email])).rowCount).toBe(1);
    const issued = await s.users.issueTemporaryPassword(s.adminId, created.userId);
    expect(issued.temporaryPassword).toMatch(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/);
    await expect(signIn(email, "original-temporary-1")).rejects.toThrow();
    expect((await signIn(email, issued.temporaryPassword)).user.email).toBe(email);
    expect(await s.users.mustChangePassword(email)).toBe(true);
    const typed = await s.users.issueTemporaryPassword(s.adminId, created.userId, "typed-new-temporary-9");
    expect(typed.temporaryPassword).toBe("typed-new-temporary-9");
    const audit = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE action = 'kernel.user.temporary_password_issued' AND tenant_id = $1`, [s.tenantId]);
    expect(audit.rowCount).toBeGreaterThanOrEqual(2);
  });

  it("refuses unknown users, short passwords and non-administrators", async () => {
    const s = await setup();
    await expect(s.users.issueTemporaryPassword(s.adminId, crypto.randomUUID())).rejects.toThrow(/user not found/);
    await expect(s.users.issueTemporaryPassword(s.adminId, s.plain, "short")).rejects.toThrow(/at least 12 characters/);
    await expect(s.users.issueTemporaryPassword(s.plain, s.adminId)).rejects.toThrow(/permission denied/);
  });

  it("creates the login for a tenant user who never had one", async () => {
    const s = await setup();
    const issued = await s.users.issueTemporaryPassword(s.adminId, s.plain);
    expect((await signIn(`tplain${n}@x.example`, issued.temporaryPassword)).user.name).toBe("Plain");
  });
});
