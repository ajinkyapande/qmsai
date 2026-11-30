import { describe, expect, it } from "vitest";
import { completeDueItem, runDueScan, scheduleDueItem, type DueItemInput } from "../src/due/due-items";
import { assignRole, createUser, defineRole, setUserStatus } from "../src/identity/users";
import { deliverNotifications, listInbox, type Notifier, type OutgoingNotification } from "../src/notify/notifications";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();
const DAY = 86_400_000;

async function setup() {
  const tenantId = await createTenant(admin);
  const ids = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "owner", name: "Owner", permissions: ["doc.review"] });
    await defineRole(c, { key: "head", name: "QA Head", permissions: ["doc.escalation"] });
    const owner1 = await createUser(c, { email: "o1@x.example", displayName: "O1" });
    const owner2 = await createUser(c, { email: "o2@x.example", displayName: "O2" });
    const head = await createUser(c, { email: "head@x.example", displayName: "Head" });
    const solo = await createUser(c, { email: "solo@x.example", displayName: "Solo" });
    await assignRole(c, { userId: owner1, roleKey: "owner", reason: "x" });
    await assignRole(c, { userId: owner2, roleKey: "owner", reason: "x" });
    await assignRole(c, { userId: head, roleKey: "head", reason: "x" });
    return { owner1, owner2, head, solo };
  });
  return { tenantId, ...ids };
}

const due = new Date("2027-01-31T00:00:00Z");
const base: DueItemInput = {
  kind: "doc.periodic_review",
  recordType: "doc.revision",
  recordId: "rev-1",
  title: "Periodic review of RGI-SOP-SCM-007",
  link: "/doc/revisions/rev-1",
  dueAt: due,
  reminderDays: [30, 15, 0],
  assigneePermission: "doc.review",
};

const scan = (tenantId: string, now: Date) => runDueScan(app, tenantId, { now });
const inbox = async (tenantId: string, userId: string) =>
  (await withTenant(app, { tenantId }, (c) => listInbox(c, userId))).map((n) => n.title);

describe('@req("KER-REQ-170") one open due item per kind and record', () => {
  it("replaces the dates when scheduled again", async () => {
    const s = await setup();
    const first = await withTenant(app, { tenantId: s.tenantId }, (c) => scheduleDueItem(c, base));
    const second = await withTenant(app, { tenantId: s.tenantId }, (c) =>
      scheduleDueItem(c, { ...base, dueAt: new Date("2027-03-31T00:00:00Z") }),
    );
    expect(second).toBe(first);
    const { rows } = await admin.query(`SELECT due_at FROM kernel.due_item WHERE tenant_id = $1 AND status = 'open'`, [s.tenantId]);
    expect(rows).toEqual([{ due_at: new Date("2027-03-31T00:00:00Z") }]);
  });

  it("needs exactly one kind of assignee and a permission for escalation", async () => {
    const s = await setup();
    const { assigneePermission: _omit, ...noAssignee } = base;
    for (const bad of [
      noAssignee,
      { ...base, assigneeUserId: s.owner1 },
      { ...base, escalateAt: new Date("2027-02-05T00:00:00Z") },
    ]) {
      await expect(withTenant(app, { tenantId: s.tenantId }, (c) => scheduleDueItem(c, bad))).rejects.toThrow(/assignee|escalat/);
    }
  });
});

describe('@req("KER-REQ-172") reminders before the due date', () => {
  it("sends each reminder once, only the latest one passed, to every active permission holder", async () => {
    const s = await setup();
    await withTenant(app, { tenantId: s.tenantId }, (c) => scheduleDueItem(c, base));
    expect(await scan(s.tenantId, new Date(due.getTime() - 40 * DAY))).toEqual({ reminders: 0, overdue: 0, escalations: 0 });
    expect(await scan(s.tenantId, new Date(due.getTime() - 20 * DAY))).toEqual({ reminders: 2, overdue: 0, escalations: 0 });
    expect(await scan(s.tenantId, new Date(due.getTime() - 19 * DAY))).toEqual({ reminders: 0, overdue: 0, escalations: 0 });
    // Missed runs: the scan jumps past the 15-day point and sends only that reminder.
    expect(await scan(s.tenantId, new Date(due.getTime() - 1 * DAY))).toEqual({ reminders: 2, overdue: 0, escalations: 0 });
    // On the due date itself the 0-day reminder is sent; it is not yet overdue.
    expect(await scan(s.tenantId, due)).toEqual({ reminders: 2, overdue: 0, escalations: 0 });
    expect(await inbox(s.tenantId, s.owner1)).toEqual([
      "Reminder: Periodic review of RGI-SOP-SCM-007 (due today)",
      "Reminder: Periodic review of RGI-SOP-SCM-007 (due in 15 days)",
      "Reminder: Periodic review of RGI-SOP-SCM-007 (due in 30 days)",
    ]);
  });
});

describe('@req("KER-REQ-173") overdue notice', () => {
  it("is sent once after the due date, and the default clock is the current time", async () => {
    const s = await setup();
    await withTenant(app, { tenantId: s.tenantId }, (c) =>
      scheduleDueItem(c, { ...base, dueAt: new Date(Date.now() - DAY), reminderDays: [] }),
    );
    expect(await runDueScan(app, s.tenantId)).toEqual({ reminders: 0, overdue: 2, escalations: 0 });
    expect(await runDueScan(app, s.tenantId)).toEqual({ reminders: 0, overdue: 0, escalations: 0 });
    expect(await inbox(s.tenantId, s.owner2)).toEqual(["Overdue: Periodic review of RGI-SOP-SCM-007"]);
  });
});

describe('@req("KER-REQ-174") escalation', () => {
  it("escalates once to the escalation permission holders", async () => {
    const s = await setup();
    await withTenant(app, { tenantId: s.tenantId }, (c) =>
      scheduleDueItem(c, {
        ...base,
        reminderDays: [],
        escalateAt: new Date(due.getTime() + 5 * DAY),
        escalateToPermission: "doc.escalation",
      }),
    );
    expect(await scan(s.tenantId, new Date(due.getTime() + 2 * DAY))).toEqual({ reminders: 0, overdue: 2, escalations: 0 });
    expect(await scan(s.tenantId, new Date(due.getTime() + 6 * DAY))).toEqual({ reminders: 0, overdue: 0, escalations: 1 });
    expect(await scan(s.tenantId, new Date(due.getTime() + 7 * DAY))).toEqual({ reminders: 0, overdue: 0, escalations: 0 });
    expect(await inbox(s.tenantId, s.head)).toEqual(["Escalation: Periodic review of RGI-SOP-SCM-007 is overdue"]);
  });
});

describe('@req("KER-REQ-175") recipients', () => {
  it("uses the assigned user, or active permission holders only", async () => {
    const s = await setup();
    await withTenant(app, { tenantId: s.tenantId }, async (c) => {
      const { assigneePermission: _p, ...rest } = base;
      await scheduleDueItem(c, { ...rest, recordId: "solo", assigneeUserId: s.solo });
      await setUserStatus(c, { userId: s.owner2, status: "disabled", reason: "Left" });
      await scheduleDueItem(c, { ...base, recordId: "group" });
    });
    await scan(s.tenantId, new Date(due.getTime() + DAY));
    const { rows } = await admin.query(
      `SELECT user_id, count(*)::int AS n FROM kernel.notification WHERE tenant_id = $1 GROUP BY user_id ORDER BY user_id`,
      [s.tenantId],
    );
    expect(Object.fromEntries(rows.map((r) => [r.user_id, r.n]))).toEqual({ [s.solo]: 1, [s.owner1]: 1 });
  });
});

describe('@req("KER-REQ-171") completing stops reminders', () => {
  it("sends nothing for a completed or cancelled item, and reports whether an item was open", async () => {
    const s = await setup();
    const closed = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
      await scheduleDueItem(c, base);
      await scheduleDueItem(c, { ...base, recordId: "rev-2" });
      return [
        await completeDueItem(c, { kind: base.kind, recordType: base.recordType, recordId: "rev-1" }),
        await completeDueItem(c, { kind: base.kind, recordType: base.recordType, recordId: "rev-2", status: "cancelled" }),
        await completeDueItem(c, { kind: base.kind, recordType: base.recordType, recordId: "rev-1" }),
      ];
    });
    expect(closed).toEqual([true, true, false]);
    expect(await scan(s.tenantId, new Date(due.getTime() + DAY))).toEqual({ reminders: 0, overdue: 0, escalations: 0 });
    const { rows } = await admin.query(`SELECT status FROM kernel.due_item WHERE tenant_id = $1 ORDER BY record_id`, [s.tenantId]);
    expect(rows.map((r) => r.status)).toEqual(["done", "cancelled"]);
  });
});

describe('@req("KER-REQ-176") delivery through the Notifier port', () => {
  it("sends title and link only, records results, and keeps going after a failure", async () => {
    const s = await setup();
    await withTenant(app, { tenantId: s.tenantId }, (c) => scheduleDueItem(c, base));
    await scan(s.tenantId, new Date(due.getTime() + DAY));
    const sent: OutgoingNotification[] = [];
    const notifier: Notifier = {
      send: async (m) => {
        if (m.email === "o1@x.example") throw new Error("mailbox full");
        sent.push(m);
      },
    };
    expect(await deliverNotifications(app, s.tenantId, notifier, { maxAttempts: 2 })).toEqual({ sent: 1, failed: 1 });
    expect(sent).toEqual([{ email: "o2@x.example", title: "Overdue: Periodic review of RGI-SOP-SCM-007", link: "/doc/revisions/rev-1" }]);
    expect(Object.keys(sent[0]!).sort()).toEqual(["email", "link", "title"]);
    // Retried on the next run until the maximum; sent ones are not sent again.
    expect(await deliverNotifications(app, s.tenantId, notifier, { maxAttempts: 2 })).toEqual({ sent: 0, failed: 1 });
    expect(await deliverNotifications(app, s.tenantId, notifier, { maxAttempts: 2 })).toEqual({ sent: 0, failed: 0 });
    const { rows } = await admin.query(
      `SELECT delivery_status, delivery_attempts, last_error FROM kernel.notification WHERE tenant_id = $1 ORDER BY delivery_status`,
      [s.tenantId],
    );
    expect(rows).toEqual([
      { delivery_status: "failed", delivery_attempts: 2, last_error: "mailbox full" },
      { delivery_status: "sent", delivery_attempts: 1, last_error: null },
    ]);
  });

  it("uses a default of three attempts", async () => {
    const s = await setup();
    await withTenant(app, { tenantId: s.tenantId }, (c) => scheduleDueItem(c, { ...base, assigneePermission: "doc.escalation" }));
    await scan(s.tenantId, new Date(due.getTime() + DAY));
    const failing: Notifier = { send: async () => Promise.reject(new Error("down")) };
    for (let i = 0; i < 4; i++) await deliverNotifications(app, s.tenantId, failing);
    const { rows } = await admin.query(`SELECT delivery_attempts FROM kernel.notification WHERE tenant_id = $1`, [s.tenantId]);
    expect(rows).toEqual([{ delivery_attempts: 3 }]);
  });
});

describe('@req("KER-REQ-177") per-tenant, repeatable scan', () => {
  it("never touches another tenant's items", async () => {
    const [a, b] = [await setup(), await setup()];
    await withTenant(app, { tenantId: b.tenantId }, (c) => scheduleDueItem(c, base));
    expect(await scan(a.tenantId, new Date(due.getTime() + DAY))).toEqual({ reminders: 0, overdue: 0, escalations: 0 });
    expect(await scan(b.tenantId, new Date(due.getTime() + DAY))).toEqual({ reminders: 0, overdue: 2, escalations: 0 });
  });
});
