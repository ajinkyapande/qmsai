import { expect, test } from "@playwright/test";
import { passwordOf, session, signIn, submitForm } from "./helpers";

/** Profile (KER-REQ-103): rename, password checks, a real password change and back. Uses the trainer account. */
test.describe.configure({ mode: "serial" });

const temp = "e2e-temporary-password-123";

test("the profile shows the user's roles and e-mail", async ({ browser }) => {
  const { page, context } = await session(browser, "trainer");
  await page.goto("/profile");
  await expect(page.locator(".content")).toContainText("My roles");
  await expect(page.locator(".content")).toContainText("trainer@qms-demo.example");
  await context.close();
});

test("renaming works, shows everywhere, and can be undone", async ({ browser }) => {
  const { page, context } = await session(browser, "trainer");
  await page.goto("/profile");
  const original = await page.locator('input[name="displayName"]').inputValue();
  expect(await submitForm(page, '[name="displayName"]', { displayName: `${original} (e2e)` })).toContain("Name updated");
  await expect(page.locator(".sidebar-footer")).toContainText(`${original} (e2e)`);
  await submitForm(page, '[name="displayName"]', { displayName: original });
  await expect(page.locator(".sidebar-footer")).not.toContainText("(e2e)");
  await context.close();
});

test("a password change is refused when the repeat differs or the current password is wrong", async ({ browser }) => {
  const { page, context } = await session(browser, "trainer");
  await page.goto("/profile");
  expect(await submitForm(page, '[name="newPassword"]', { currentPassword: passwordOf("trainer"), newPassword: "a-long-new-password-1", confirmPassword: "different-password-2" })).toContain("do not match");
  await page.goto("/profile");
  await submitForm(page, '[name="newPassword"]', { currentPassword: "wrong-password", newPassword: "a-long-new-password-1", confirmPassword: "a-long-new-password-1" });
  await expect(page.locator(".content .alert.error")).toBeVisible();
  await context.close();
});

test("changing the password works: the new one signs in, the old one no longer does, and it can be changed back", async ({ browser }) => {
  const { page, context } = await session(browser, "trainer");
  await page.goto("/profile");
  expect(await submitForm(page, '[name="newPassword"]', { currentPassword: passwordOf("trainer"), newPassword: temp, confirmPassword: temp })).toContain("Password changed");
  await context.close();

  const old = await browser.newContext();
  const oldPage = await old.newPage();
  await signIn(oldPage, "trainer");
  await expect(oldPage).toHaveURL(/\/login/);
  await old.close();

  const fresh = await browser.newContext();
  const freshPage = await fresh.newPage();
  await signIn(freshPage, "trainer", temp);
  await freshPage.waitForURL("/");
  await freshPage.goto("/profile");
  expect(await submitForm(freshPage, '[name="newPassword"]', { currentPassword: temp, newPassword: passwordOf("trainer"), confirmPassword: passwordOf("trainer") })).toContain("Password changed");
  await fresh.close();
});
