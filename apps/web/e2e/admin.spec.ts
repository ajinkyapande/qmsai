import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { flashText, session, signIn, submitForm } from "./helpers";

/** User administration: invite by e-mail, first sign-in through the link, role change, disable. Mails go to a local outbox. */
test.describe.configure({ mode: "serial" });

const OUTBOX = path.resolve(import.meta.dirname, "../.mail-outbox.local");
const invitee = `new.checker.${Date.now()}@qms-demo.example`;
const chosen = "neha chooses this one 1";
let admin: Page;

test.beforeAll(async ({ browser }) => {
  admin = (await session(browser, "admin")).page;
});
test.afterAll(async () => {
  await admin.context().close();
});

const row = () => admin.locator("li.user-row").filter({ hasText: invitee });

test("the administrator invites a user with the Checker role", async () => {
  await admin.goto("/admin/users");
  const banner = await submitForm(admin, admin.locator("form#invite"), { name: "Neha Checker", email: invitee, roleKeys: "checker" });
  expect(banner).toContain(`Invitation sent to ${invitee}`);
  await expect(row()).toContainText("Checker");
});

test("the invitation e-mail has a set-password link that opens the choose-password page", async ({ page }) => {
  expect(existsSync(OUTBOX)).toBe(true);
  const mail = readFileSync(OUTBOX, "utf8").split("\n").filter((l) => l.includes(invitee)).at(-1) ?? "";
  const link = /(https?:\/\/\S+\/api\/auth\/reset-password\/[^\s"\\]+)/.exec(mail)?.[1];
  expect(link, "a set-password link in the mail").toBeTruthy();
  await page.goto(link as string);
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  const mismatch = await submitForm(page, '[name="token"]', { password: chosen, confirm: "something else entirely 2" });
  expect(mismatch).toContain("do not match");
  const saved = await submitForm(page, '[name="token"]', { password: chosen, confirm: chosen });
  expect(saved).toContain("Password saved");
});

test("the invited user signs in with the new password and has the Checker permissions only", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(invitee);
  await page.getByLabel("Password").fill(chosen);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: /Good to see you, Checker/ })).toBeVisible();
  await page.goto("/profile");
  await expect(page.locator(".content")).toContainText("Checker");
  await page.goto("/admin/users");
  await expect(page.locator(".content .alert.error")).toContainText(/administrators/i);
});

test("the administrator changes the user's roles with a reason, and the roles show on the user", async () => {
  await admin.goto("/admin/users");
  const form = row().locator("form").filter({ has: admin.locator('[name="reason"]') });
  const banner = await submitForm(admin, form, { roleKeys: "trainer", reason: "Moved to training duties (e2e)" });
  expect(banner).toContain("Roles saved");
  await expect(row()).toContainText("Trainer");
});

test("the administrator disables the user, who can then no longer sign in", async ({ page }) => {
  await admin.goto("/admin/users");
  const form = row().locator("form").filter({ has: admin.locator('input[name="active"]') });
  expect(await submitForm(admin, form)).toContain("User disabled");
  await expect(row()).toContainText("Disabled");
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(invitee);
  await page.getByLabel("Password").fill(chosen);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator(".alert.error")).toBeVisible();
});

test("the administrator can enable the user again, and an invitation can be sent again", async () => {
  await admin.goto("/admin/users");
  expect(await submitForm(admin, row().locator("form").filter({ has: admin.locator('input[name="active"]') }))).toContain("User enabled");
  await admin.goto("/admin/users");
  expect(await submitForm(admin, row().locator("form").filter({ has: admin.locator('[name="userId"]') }).filter({ hasText: "Send invitation again" }))).toContain("Invitation sent again");
  void flashText;
  void signIn;
});

test("the administrator cannot disable themselves (no such button on their own row)", async () => {
  await admin.goto("/admin/users");
  const own = admin.locator("li.user-row").filter({ hasText: "admin@qms-demo.example" });
  await expect(own.locator('input[name="active"]')).toHaveCount(0);
});
