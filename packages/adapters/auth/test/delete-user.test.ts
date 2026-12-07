import { appendAuditEvent, assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import pg from "pg";
import { afterAll, describe, expect, inject, it } from "vitest";
import { createAuth, createAuthPool } from "../src/auth";
import { createUserAdmin } from "../src/users";

const authPool = createAuthPool(inject("appUrl"));
const app = new pg.Pool({ connectionString: inject("appUrl") });
const admin = new pg.Pool({ connectionString: inject("adminUrl") });
afterAll(async () => {
  await Promise.all([authPool.end(), app.end(), admin.end()]);
});

const SECRET = "test-secret-0123456789-0123456789-abcdef";
const BASE = "http://localhost:3000";
const signIn = (email: string, password: string) => createAuth({ authPool, secret: SECRET, baseURL: BASE, plugins: [], allowSignUp: false }).api.signInEmail({ body: { email, password } });

let n = 0;
async function setup() {
  n += 1;
  const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES ($1) RETURNING id`, [`del-${n}-${Date.now()}`]);
  const tenantId = rows[0]!.id;
  const ids = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "admin", name: "Administrator", permissions: ["kernel.user.admin"] });
    const adminId = await createUser(c, { email: `dadmin${n}@x.example`, displayName: "Adi Admin" });
    await assignRole(c, { userId: adminId, roleKey: "admin", reason: "setup" });
    const plain = await createUser(c, { email: `dplain${n}@x.example`, displayName: "Plain" });
    return { adminId, plain };
  });
  const users = createUserAdmin({ appPool: app, tenantId, authPool, secret: SECRET, baseURL: BASE, sendMail: async () => undefined });
  return { tenantId, ...ids, users };
}

describe('@req("AUTH-REQ-014") the admin deletes a user who never did anything', () => {
  it("removes the user and their sign-in record, and the address can be used again", async () => {
    const s = await setup();
    const email = `gone${n}@x.example`;
    const created = await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Gone Soon", roleKeys: ["admin"], temporaryPassword: "first-temporary-pass" });
    await signIn(email, "first-temporary-pass");
    await s.users.deleteUser(s.adminId, { userId: created.userId, reason: "Created by mistake" });
    expect((await s.users.listUsers(s.adminId)).some((u) => u.userId === created.userId)).toBe(false);
    expect((await authPool.query(`SELECT 1 FROM qms_auth."user" WHERE lower(email) = lower($1)`, [email])).rowCount).toBe(0);
    await expect(signIn(email, "first-temporary-pass")).rejects.toThrow();
    const again = await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Gone Soon", roleKeys: [], temporaryPassword: "second-temporary-pass" });
    expect((await signIn(email, "second-temporary-pass")).user.email).toBe(email);
    expect(again.userId).not.toBe(created.userId);
  });

  it("refuses a user with history (the login stays), yourself, a non-administrator and a missing reason", async () => {
    const s = await setup();
    const email = `busy${n}@x.example`;
    const busy = await s.users.createWithTemporaryPassword(s.adminId, { email, name: "Busy", roleKeys: [], temporaryPassword: "busy-temporary-pass" });
    await withTenant(app, { tenantId: s.tenantId, userId: busy.userId }, (c) => appendAuditEvent(c, { action: "test.did_something", recordType: "test.record", recordId: "r1" }));
    await expect(s.users.deleteUser(s.adminId, { userId: busy.userId, reason: "Cleanup" })).rejects.toThrow(/has history in the system/);
    expect((await signIn(email, "busy-temporary-pass")).user.email).toBe(email);
    await expect(s.users.deleteUser(s.adminId, { userId: s.adminId, reason: "Cleanup" })).rejects.toThrow(/cannot delete yourself/);
    await expect(s.users.deleteUser(s.plain, { userId: busy.userId, reason: "Cleanup" })).rejects.toThrow(/permission denied/);
    await expect(s.users.deleteUser(s.adminId, { userId: s.plain, reason: " " })).rejects.toThrow(/reason is required/i);
  });
});
