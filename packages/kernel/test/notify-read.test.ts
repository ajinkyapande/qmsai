import { describe, expect, it } from "vitest";
import { createUser } from "../src/identity/users";
import { countUnread, createNotifications, listInbox, markNotificationsRead } from "../src/notify/notifications";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

async function setup() {
  const tenantId = await createTenant(admin);
  const users = await withTenant(app, { tenantId }, async (c) => {
    const ann = await createUser(c, { email: "ann@x.example", displayName: "Ann" });
    const ben = await createUser(c, { email: "ben@x.example", displayName: "Ben" });
    for (const key of ["a", "b", "c"]) {
      await createNotifications(c, { userIds: [ann, ben], kind: "test", title: `Task ${key}`, link: `/t/${key}`, dedupeKey: key });
    }
    return { ann, ben };
  });
  return { tenantId, ...users };
}

describe('@req("KER-REQ-179") users mark their own notifications read', () => {
  it("counts unread, marks one or all read, and keeps read ones in the inbox", async () => {
    const s = await setup();
    const as = <T,>(userId: string, fn: (c: Parameters<typeof countUnread>[0]) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId }, fn);
    expect(await as(s.ann, (c) => countUnread(c, s.ann))).toBe(3);
    const inbox = await as(s.ann, (c) => listInbox(c, s.ann));
    expect(await as(s.ann, (c) => markNotificationsRead(c, s.ann, [inbox[0]!.id]))).toBe(1);
    expect(await as(s.ann, (c) => countUnread(c, s.ann))).toBe(2);
    // Marking again changes nothing; Ben's notifications are untouched by Ann.
    expect(await as(s.ann, (c) => markNotificationsRead(c, s.ann, [inbox[0]!.id]))).toBe(0);
    const bensFirst = (await as(s.ben, (c) => listInbox(c, s.ben)))[0]!.id;
    expect(await as(s.ann, (c) => markNotificationsRead(c, s.ann, [bensFirst]))).toBe(0);
    expect(await as(s.ben, (c) => countUnread(c, s.ben))).toBe(3);
    expect(await as(s.ann, (c) => markNotificationsRead(c, s.ann))).toBe(2);
    expect(await as(s.ann, (c) => countUnread(c, s.ann))).toBe(0);
    const after = await as(s.ann, (c) => listInbox(c, s.ann));
    expect(after).toHaveLength(3);
    expect(after.every((n) => n.readAt instanceof Date)).toBe(true);
  });

  it("only works for the signed-in user and never across tenants", async () => {
    const [a, b] = [await setup(), await setup()];
    await expect(withTenant(app, { tenantId: a.tenantId, userId: a.ben }, (c) => markNotificationsRead(c, a.ann))).rejects.toThrow(
      /only your own notifications/,
    );
    await expect(withTenant(app, { tenantId: a.tenantId }, (c) => countUnread(c, a.ann))).rejects.toThrow(/only your own notifications/);
    // A user id from tenant B finds nothing in tenant A.
    expect(await withTenant(app, { tenantId: a.tenantId, userId: b.ann }, (c) => countUnread(c, b.ann))).toBe(0);
  });
});
