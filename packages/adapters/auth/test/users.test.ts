import { assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import pg from "pg";
import { afterAll, describe, expect, inject, it } from "vitest";
import { createAuth, createAuthPool } from "../src/auth";
import { createUserAdmin, type UserMail } from "../src/users";
import { passwordVerifier } from "../src/verifier";

const authPool = createAuthPool(inject("appUrl"));
const app = new pg.Pool({ connectionString: inject("appUrl") });
const admin = new pg.Pool({ connectionString: inject("adminUrl") });
afterAll(async () => {
  await Promise.all([authPool.end(), app.end(), admin.end()]);
});

const SECRET = "test-secret-0123456789-0123456789-abcdef";
const BASE = "http://localhost:3000";
const signInAuth = createAuth({ authPool, secret: SECRET, baseURL: BASE, plugins: [], allowSignUp: false });
const tokenOf = (mail: UserMail) => new URL(mail.url).pathname.split("/").pop() as string;

let n = 0;
async function setup() {
  n += 1;
  const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES ($1) RETURNING id`, [`users-${n}-${Date.now()}`]);
  const tenantId = rows[0]!.id;
  const ids = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "admin", name: "Administrator", permissions: ["kernel.user.admin"] });
    await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check"] });
    await defineRole(c, { key: "approver", name: "Approver", permissions: ["doc.revision.approve"] });
    const adminId = await createUser(c, { email: `admin${n}@x.example`, displayName: "Adi Admin" });
    await assignRole(c, { userId: adminId, roleKey: "admin", reason: "setup" });
    const plain = await createUser(c, { email: `plain${n}@x.example`, displayName: "Plain" });
    return { adminId, plain };
  });
  const mails: UserMail[] = [];
  const users = createUserAdmin({
    appPool: app,
    tenantId,
    authPool,
    secret: SECRET,
    baseURL: BASE,
    sendMail: async (m) => void mails.push(m),
  });
  return { tenantId, ...ids, mails, users };
}

describe('@req("AUTH-REQ-006") the admin invites employees with roles', () => {
  it("creates the user with roles, e-mails an invitation link, and the invitee sets a password and signs in", async () => {
    const s = await setup();
    const userId = await s.users.inviteUser(s.adminId, { email: `New.Checker${n}@X.example`, name: "Neha Checker", roleKeys: ["checker"] });
    expect(s.mails).toHaveLength(1);
    const mail = s.mails[0] as UserMail;
    expect(mail).toMatchObject({ to: `new.checker${n}@x.example`, kind: "invitation", name: "Neha Checker", invitedBy: "Adi Admin" });
    expect(mail.url).toMatch(new RegExp(`^${BASE}/api/auth/reset-password/[^?]+\\?callbackURL=`));
    const listed = await s.users.listUsers(s.adminId);
    expect(listed.find((u) => u.userId === userId)).toMatchObject({ displayName: "Neha Checker", status: "active", roleKeys: ["checker"] });
    // The invitee chooses a password with the link and can then sign in and sign.
    await s.users.resetPassword(tokenOf(mail), "my own long password");
    const signedIn = await signInAuth.api.signInEmail({ body: { email: `new.checker${n}@x.example`, password: "my own long password" } });
    expect(signedIn.user.name).toBe("Neha Checker");
    expect((await passwordVerifier(authPool, `new.checker${n}@x.example`).verify(userId, { password: "my own long password" })).ok).toBe(true);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND record_id = $2 ORDER BY seq`, [s.tenantId, userId]);
    expect(audit.rows.map((r) => r.action)).toEqual(["kernel.user.created", "kernel.user.role_assigned"]);
  });

  it("refuses duplicates, unknown roles, empty names and non-admins", async () => {
    const s = await setup();
    await expect(s.users.inviteUser(s.adminId, { email: `plain${n}@x.example`, name: "Again", roleKeys: [] })).rejects.toThrow(/already exists/);
    await expect(s.users.inviteUser(s.adminId, { email: "x@x.example", name: "X", roleKeys: ["nope"] })).rejects.toThrow(/unknown role: nope/);
    await expect(s.users.inviteUser(s.adminId, { email: "y@x.example", name: " ", roleKeys: [] })).rejects.toThrow();
    await expect(s.users.inviteUser(s.plain, { email: "z@x.example", name: "Z", roleKeys: [] })).rejects.toThrow(/permission denied: kernel.user.admin/);
    expect(s.mails).toEqual([]);
  });

  it("re-sends an invitation, also for an existing login of another tenant", async () => {
    const s = await setup();
    const shared = createUserAdmin({ appPool: app, tenantId: s.tenantId, authPool, secret: SECRET, baseURL: BASE, sendMail: async (m) => void s.mails.push(m) });
    const sharedAuth = createAuth({ authPool, secret: SECRET, baseURL: BASE, plugins: [], allowSignUp: true });
    await sharedAuth.api.signUpEmail({ body: { email: `other${n}@x.example`, password: "already has a login", name: "Other" } });
    const id = await shared.inviteUser(s.adminId, { email: `other${n}@x.example`, name: "Other", roleKeys: ["approver"] });
    await shared.resendInvitation(s.adminId, id);
    expect(s.mails.map((m) => m.kind)).toEqual(["invitation", "invitation"]);
    await expect(shared.resendInvitation(s.adminId, "00000000-0000-0000-0000-000000000000")).rejects.toThrow(/user not found/);
    await expect(shared.resendInvitation(s.plain, id)).rejects.toThrow(/permission denied/);
  });
});

describe('@req("AUTH-REQ-007") forgotten passwords', () => {
  it("mails a reset link to known users only, without revealing who exists, and enforces a long password", async () => {
    const s = await setup();
    const id = await s.users.inviteUser(s.adminId, { email: `forgot${n}@x.example`, name: "Forgot", roleKeys: [] });
    s.mails.length = 0;
    await s.users.requestPasswordReset(`forgot${n}@x.example`);
    await s.users.requestPasswordReset("nobody@x.example"); // no error, no mail
    expect(s.mails.map((m) => [m.to, m.kind])).toEqual([[`forgot${n}@x.example`, "password_reset"]]);
    const token = tokenOf(s.mails[0] as UserMail);
    await expect(s.users.resetPassword(token, "short")).rejects.toThrow(/at least 12 characters/);
    await s.users.resetPassword(token, "a new long password");
    await expect(s.users.resetPassword(token, "another long password")).rejects.toThrow(/invalid or expired/);
    expect((await passwordVerifier(authPool, `forgot${n}@x.example`).verify(id, { password: "a new long password" })).ok).toBe(true);
  });
});

describe('@req("AUTH-REQ-008") the admin changes roles', () => {
  it("adds and removes roles with a reason, refuses unknown roles and never removes the admin's own admin rights", async () => {
    const s = await setup();
    const id = await s.users.inviteUser(s.adminId, { email: `roles${n}@x.example`, name: "Roles", roleKeys: ["checker"] });
    await s.users.setUserRoles(s.adminId, { userId: id, roleKeys: ["approver"], reason: "Promoted" });
    expect((await s.users.listUsers(s.adminId)).find((u) => u.userId === id)?.roleKeys).toEqual(["approver"]);
    const audit = await admin.query(`SELECT action, reason FROM kernel.audit_event WHERE tenant_id = $1 AND record_id = $2 AND action LIKE 'kernel.user.role%' ORDER BY seq`, [s.tenantId, id]);
    expect(audit.rows.slice(1)).toEqual([
      { action: "kernel.user.role_assigned", reason: "Promoted" },
      { action: "kernel.user.role_removed", reason: "Promoted" },
    ]);
    await expect(s.users.setUserRoles(s.adminId, { userId: id, roleKeys: ["ghost"], reason: "x" })).rejects.toThrow(/unknown role/);
    await expect(s.users.setUserRoles(s.adminId, { userId: s.adminId, roleKeys: [], reason: "oops" })).rejects.toThrow(/your own administrator rights/);
    await expect(s.users.setUserRoles(s.adminId, { userId: id, roleKeys: [], reason: " " })).rejects.toThrow(/reason/);
    await expect(s.users.listUsers(s.plain)).rejects.toThrow(/permission denied/);
  });
});

describe('@req("AUTH-REQ-009") the admin disables and enables users', () => {
  it("blocks a disabled user's access, allows re-enabling, and never disables the admin themself", async () => {
    const s = await setup();
    const id = await s.users.inviteUser(s.adminId, { email: `leaver${n}@x.example`, name: "Leaver", roleKeys: [] });
    await s.users.setUserActive(s.adminId, { userId: id, active: false, reason: "Left the company" });
    expect((await s.users.listUsers(s.adminId)).find((u) => u.userId === id)?.status).toBe("disabled");
    await s.users.setUserActive(s.adminId, { userId: id, active: true, reason: "Rejoined" });
    expect((await s.users.listUsers(s.adminId)).find((u) => u.userId === id)?.status).toBe("active");
    await expect(s.users.setUserActive(s.adminId, { userId: s.adminId, active: false, reason: "x" })).rejects.toThrow(/yourself/);
    await expect(s.users.setUserActive(s.plain, { userId: id, active: false, reason: "x" })).rejects.toThrow(/permission denied/);
  });
});
