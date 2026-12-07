import { describe, expect, it } from "vitest";
import {
  assignRole,
  createUser,
  defineRole,
  deleteUnusedUser,
  hasPermission,
  removeRole,
  setDisplayName,
  setUserStatus,
} from "../src/identity/users";
import { appendAuditEvent } from "../src/audit/append";
import { scheduleDueItem } from "../src/due/due-items";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

describe('@req("KER-REQ-100") users per tenant', () => {
  it("creates users with an e-mail unique per tenant, ignoring case", async () => {
    const [a, b] = [await createTenant(admin), await createTenant(admin)];
    await withTenant(app, { tenantId: a }, (c) => createUser(c, { email: "QA@rgi.example", displayName: "QA Head" }));
    await expect(
      withTenant(app, { tenantId: a }, (c) => createUser(c, { email: "qa@rgi.example", displayName: "Dup" })),
    ).rejects.toThrow(/duplicate key/);
    // The same address is fine in another tenant.
    await withTenant(app, { tenantId: b }, (c) => createUser(c, { email: "qa@rgi.example", displayName: "Other" }));
  });

  it("records user creation and status changes in the audit trail", async () => {
    const tenantId = await createTenant(admin);
    const userId = await withTenant(app, { tenantId }, (c) => createUser(c, { email: "a@x.example", displayName: "A" }));
    await withTenant(app, { tenantId }, (c) => setUserStatus(c, { userId, status: "disabled", reason: "Left company" }));
    const { rows } = await admin.query(
      `SELECT action, reason, after FROM kernel.audit_event WHERE tenant_id = $1 ORDER BY seq`,
      [tenantId],
    );
    expect(rows).toEqual([
      { action: "kernel.user.created", reason: null, after: { email: "a@x.example", display_name: "A", status: "active" } },
      { action: "kernel.user.status_changed", reason: "Left company", after: { status: "disabled" } },
    ]);
  });

  it("refuses a status change without a reason or for an unknown user", async () => {
    const tenantId = await createTenant(admin);
    const userId = await withTenant(app, { tenantId }, (c) => createUser(c, { email: "a@x.example", displayName: "A" }));
    await expect(
      withTenant(app, { tenantId }, (c) => setUserStatus(c, { userId, status: "disabled", reason: " " })),
    ).rejects.toThrow(/reason/);
    await expect(
      withTenant(app, { tenantId }, (c) =>
        setUserStatus(c, { userId: "00000000-0000-4000-8000-000000000000", status: "disabled", reason: "x" }),
      ),
    ).rejects.toThrow(/unknown user/);
  });
});

describe('@req("KER-REQ-101") permissions come from roles of active users', () => {
  it("grants a permission only through an assigned role and only while active", async () => {
    const tenantId = await createTenant(admin);
    const result = await withTenant(app, { tenantId }, async (c) => {
      const userId = await createUser(c, { email: "qa@x.example", displayName: "QA" });
      await defineRole(c, { key: "qa_head", name: "QA Head", permissions: ["doc.revision.approve", "doc.revision.check"] });
      const before = await hasPermission(c, userId, "doc.revision.approve");
      await assignRole(c, { userId, roleKey: "qa_head", reason: "Appointed" });
      const granted = await hasPermission(c, userId, "doc.revision.approve");
      const other = await hasPermission(c, userId, "sup.lot.release");
      await setUserStatus(c, { userId, status: "disabled", reason: "Left" });
      const afterDisable = await hasPermission(c, userId, "doc.revision.approve");
      return { before, granted, other, afterDisable };
    });
    expect(result).toEqual({ before: false, granted: true, other: false, afterDisable: false });
  });

  it("replaces a role's permissions when the role is defined again", async () => {
    const tenantId = await createTenant(admin);
    const result = await withTenant(app, { tenantId }, async (c) => {
      const userId = await createUser(c, { email: "u@x.example", displayName: "U" });
      await defineRole(c, { key: "r", name: "R", permissions: ["a.b.c"] });
      await assignRole(c, { userId, roleKey: "r", reason: "x" });
      await defineRole(c, { key: "r", name: "R2", permissions: ["d.e.f"] });
      return [await hasPermission(c, userId, "a.b.c"), await hasPermission(c, userId, "d.e.f")];
    });
    expect(result).toEqual([false, true]);
  });

  it("does not see roles of another tenant", async () => {
    const [a, b] = [await createTenant(admin), await createTenant(admin)];
    await withTenant(app, { tenantId: a }, (c) => defineRole(c, { key: "qa", name: "QA", permissions: ["x.y.z"] }));
    const userB = await withTenant(app, { tenantId: b }, (c) => createUser(c, { email: "b@x.example", displayName: "B" }));
    await expect(
      withTenant(app, { tenantId: b }, (c) => assignRole(c, { userId: userB, roleKey: "qa", reason: "x" })),
    ).rejects.toThrow(/unknown role/);
  });
});

describe('@req("KER-REQ-102") role changes are audited and published', () => {
  it("writes audit events and kernel.user.role_changed for assign and remove", async () => {
    const tenantId = await createTenant(admin);
    const userId = await withTenant(app, { tenantId }, async (c) => {
      const id = await createUser(c, { email: "u@x.example", displayName: "U" });
      await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check"] });
      await assignRole(c, { userId: id, roleKey: "checker", reason: "Training complete" });
      await removeRole(c, { userId: id, roleKey: "checker", reason: "Moved department" });
      return id;
    });
    const audit = await admin.query(
      `SELECT action, reason FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'kernel.user.role%' ORDER BY seq`,
      [tenantId],
    );
    expect(audit.rows).toEqual([
      { action: "kernel.user.role_assigned", reason: "Training complete" },
      { action: "kernel.user.role_removed", reason: "Moved department" },
    ]);
    const events = await admin.query(
      `SELECT type, payload FROM kernel.outbox WHERE tenant_id = $1 ORDER BY position`,
      [tenantId],
    );
    expect(events.rows.map((r) => r.payload)).toEqual([
      { userId, roleKey: "checker", change: "assigned" },
      { userId, roleKey: "checker", change: "removed" },
    ]);
    expect(new Set(events.rows.map((r) => r.type))).toEqual(new Set(["kernel.user.role_changed"]));
  });

  it("refuses role changes without a reason, and removal of a role the user does not have", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, async (c) => {
      const userId = await createUser(c, { email: "u@x.example", displayName: "U" });
      await defineRole(c, { key: "r", name: "R", permissions: [] });
      await expect(assignRole(c, { userId, roleKey: "r", reason: "" })).rejects.toThrow(/reason/);
    });
    await withTenant(app, { tenantId }, async (c) => {
      const { rows } = await c.query<{ id: string }>(`SELECT id FROM kernel.app_user LIMIT 1`);
      await expect(removeRole(c, { userId: rows[0]!.id, roleKey: "r", reason: "x" })).rejects.toThrow(/not assigned/);
    });
  });
});

describe('@req("KER-REQ-103") display names', () => {
  it("lets users rename themselves, admins rename anyone, and audits before and after", async () => {
    const tenantId = await createTenant(admin);
    const ids = await withTenant(app, { tenantId }, async (c) => {
      await defineRole(c, { key: "admin", name: "Admin", permissions: ["kernel.user.admin"] });
      const a = await createUser(c, { email: "asha@x.example", displayName: "Asha" });
      const b = await createUser(c, { email: "ravi@x.example", displayName: "Ravi" });
      const root = await createUser(c, { email: "root@x.example", displayName: "Root" });
      await assignRole(c, { userId: root, roleKey: "admin", reason: "setup" });
      return { a, b, root };
    });
    const as = (userId: string | undefined, fn: Parameters<typeof withTenant>[2]) => withTenant(app, userId ? { tenantId, userId } : { tenantId }, fn);
    await as(ids.a, (c) => setDisplayName(c, { userId: ids.a, displayName: "  Asha Author " }));
    await expect(as(ids.a, (c) => setDisplayName(c, { userId: ids.b, displayName: "Hacked" }))).rejects.toThrow(/only your own name/);
    await expect(as(ids.a, (c) => setDisplayName(c, { userId: ids.a, displayName: " " }))).rejects.toThrow(/cannot be empty/);
    await expect(as(undefined, (c) => setDisplayName(c, { userId: ids.a, displayName: "x" }))).rejects.toThrow(/no signed-in user/);
    await as(ids.root, (c) => setDisplayName(c, { userId: ids.b, displayName: "Ravi Reviewer" }));
    await expect(as(ids.root, (c) => setDisplayName(c, { userId: "00000000-0000-0000-0000-000000000000", displayName: "x" }))).rejects.toThrow(/unknown user/);
    const names = await admin.query(`SELECT display_name FROM kernel.app_user WHERE tenant_id = $1 ORDER BY email`, [tenantId]);
    expect(names.rows.map((r) => r.display_name)).toEqual(["Asha Author", "Ravi Reviewer", "Root"]);
    const audit = await admin.query(`SELECT before, after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.user.renamed' ORDER BY seq`, [tenantId]);
    expect(audit.rows).toEqual([
      { before: { displayName: "Asha" }, after: { displayName: "Asha Author" } },
      { before: { displayName: "Ravi" }, after: { displayName: "Ravi Reviewer" } },
    ]);
  });
});

describe('@req("KER-REQ-104") an administrator deletes a user who never did anything', () => {
  async function company() {
    const tenantId = await createTenant(admin);
    const ids = await withTenant(app, { tenantId }, async (c) => {
      await defineRole(c, { key: "admin", name: "Administrator", permissions: ["kernel.user.admin"] });
      await defineRole(c, { key: "staff", name: "Staff", permissions: [] });
      const adminId = await createUser(c, { email: "admin@x.example", displayName: "Adi Admin" });
      await assignRole(c, { userId: adminId, roleKey: "admin", reason: "setup" });
      const plain = await createUser(c, { email: "plain@x.example", displayName: "Plain Person" });
      await assignRole(c, { userId: plain, roleKey: "staff", reason: "setup" });
      return { adminId, plain };
    });
    const as = <T,>(userId: string | undefined, fn: (c: import("pg").PoolClient) => Promise<T>) => withTenant(app, userId ? { tenantId, userId } : { tenantId }, fn);
    return { tenantId, ...ids, as };
  }

  it("deletes a user with no history, with their role links, audits it, and frees the e-mail address", async () => {
    const s = await company();
    const gone = await s.as(s.adminId, (c) => deleteUnusedUser(c, { userId: s.plain, reason: "Created by mistake" }));
    expect(gone).toEqual({ email: "plain@x.example", displayName: "Plain Person" });
    expect((await admin.query(`SELECT 1 FROM kernel.app_user WHERE id = $1`, [s.plain])).rowCount).toBe(0);
    expect((await admin.query(`SELECT 1 FROM kernel.user_role WHERE user_id = $1`, [s.plain])).rowCount).toBe(0);
    const audit = await admin.query(`SELECT before, reason FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.user.deleted'`, [s.tenantId]);
    expect(audit.rows).toEqual([{ before: { email: "plain@x.example", displayName: "Plain Person", roles: ["staff"] }, reason: "Created by mistake" }]);
    await s.as(undefined, (c) => createUser(c, { email: "plain@x.example", displayName: "Plain Again" }));
  });

  it("refuses a user who acted (an audit event names them), and a user a task is assigned to", async () => {
    const s = await company();
    const acted = await s.as(s.adminId, (c) => createUser(c, { email: "acted@x.example", displayName: "Acted" }));
    await s.as(acted, (c) => appendAuditEvent(c, { action: "test.did_something", recordType: "test.record", recordId: "r1" }));
    await expect(s.as(s.adminId, (c) => deleteUnusedUser(c, { userId: acted, reason: "Cleanup" }))).rejects.toThrow(/has history in the system/);
    const assigned = await s.as(s.adminId, (c) => createUser(c, { email: "assigned@x.example", displayName: "Assigned" }));
    await s.as(s.adminId, (c) => scheduleDueItem(c, { kind: "test.task", recordType: "test.record", recordId: "r2", title: "Do it", link: "/x", dueAt: new Date("2030-01-01T00:00:00Z"), reminderDays: [1], assigneeUserId: assigned }));
    await expect(s.as(s.adminId, (c) => deleteUnusedUser(c, { userId: assigned, reason: "Cleanup" }))).rejects.toThrow(/has history in the system/);
    expect((await admin.query(`SELECT 1 FROM kernel.app_user WHERE id = $1`, [assigned])).rowCount).toBe(1);
  });

  it("needs a reason, kernel.user.admin, another user and a user that exists", async () => {
    const s = await company();
    await expect(s.as(s.adminId, (c) => deleteUnusedUser(c, { userId: s.plain, reason: " " }))).rejects.toThrow(/reason is required/i);
    await expect(s.as(s.plain, (c) => deleteUnusedUser(c, { userId: s.adminId, reason: "x" }))).rejects.toThrow(/permission denied/);
    await expect(s.as(undefined, (c) => deleteUnusedUser(c, { userId: s.plain, reason: "x" }))).rejects.toThrow(/permission denied/);
    await expect(s.as(s.adminId, (c) => deleteUnusedUser(c, { userId: s.adminId, reason: "x" }))).rejects.toThrow(/cannot delete yourself/);
    await expect(s.as(s.adminId, (c) => deleteUnusedUser(c, { userId: crypto.randomUUID(), reason: "x" }))).rejects.toThrow(/unknown user/);
  });
});
