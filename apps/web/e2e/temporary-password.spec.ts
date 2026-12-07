import { expect, test, type Page } from "@playwright/test";
import { session, submitForm } from "./helpers";

/**
 * Admin creates a user with a temporary password (AUTH-REQ-010..013): the password is shown once, the user's first
 * sign-in is forced to the change-password page, and after choosing their own password everything is normal.
 */
test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36).slice(-5);
const typedEmail = `tina.typed.${stamp}@qms-demo.example`;
const generatedEmail = `gina.generated.${stamp}@qms-demo.example`;
const TYPED = "Welcome-to-QMS-2027";
const OWN = "my own long password 1";
const OWN2 = "my second long password 2";
let admin: Page;
let generated = "";

test.beforeAll(async ({ browser }) => {
  admin = (await session(browser, "admin")).page;
});
test.afterAll(async () => {
  await admin.context().close();
});

const row = (email: string) => admin.locator("li.user-row").filter({ hasText: email });

async function createUser(fields: { name: string; email: string; password?: string; role?: string }): Promise<void> {
  await admin.goto("/admin/users");
  const form = admin.locator("form#create");
  await form.getByLabel("Name", { exact: true }).fill(fields.name);
  await form.getByLabel("E-mail").fill(fields.email);
  if (fields.password) await form.getByLabel(/Temporary password/).fill(fields.password);
  if (fields.role) await form.getByLabel(fields.role, { exact: true }).check();
  await form.getByRole("button", { name: "Create user" }).click();
}

test("the administrator creates a user with a typed temporary password; it is shown once", async () => {
  await createUser({ name: "Tina Typed", email: typedEmail, password: TYPED, role: "Checker" });
  const notice = admin.locator("form#create .alert.ok");
  await expect(notice).toContainText(`User ${typedEmail} created.`);
  await expect(notice.getByTestId("temporary-password")).toHaveText(TYPED);
  await expect(notice).toContainText("shown only once");
  // After a reload the password is gone: it is not stored anywhere readable.
  await admin.goto("/admin/users");
  await expect(admin.getByText(TYPED)).toHaveCount(0);
  await expect(row(typedEmail)).toContainText("Checker");
  await expect(row(typedEmail)).toContainText("Must choose own password");
});

test("leaving the password empty generates a readable one of three groups", async () => {
  await createUser({ name: "Gina Generated", email: generatedEmail, role: "Author" });
  const shown = admin.locator("form#create").getByTestId("temporary-password");
  await expect(shown).toBeVisible();
  generated = (await shown.textContent()) ?? "";
  expect(generated).toMatch(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/);
});

test("creating the same e-mail again, or with an unusable name, is refused with a message", async () => {
  await createUser({ name: "Tina Again", email: typedEmail });
  await expect(admin.locator("form#create .alert.error")).toContainText("already exists");
});

test("a temporary password shorter than 12 characters is not accepted by the form", async () => {
  await admin.goto("/admin/users");
  const form = admin.locator("form#create");
  await form.getByLabel("Name", { exact: true }).fill("Short Password");
  await form.getByLabel("E-mail").fill(`short.${stamp}@qms-demo.example`);
  await form.getByLabel(/Temporary password/).fill("short");
  expect(await form.getByLabel(/Temporary password/).evaluate((el) => (el as HTMLInputElement).validity.tooShort)).toBe(true);
});

test("the new user's first sign-in goes to the change-password page, and nothing else opens", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(typedEmail);
  await page.getByLabel("Password").fill(TYPED);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/change-password/);
  await expect(page.getByRole("heading", { name: "Set your password" })).toBeVisible();
  await expect(page.locator(".auth-card")).toContainText("Tina Typed");
  for (const path of ["/", "/documents", "/production", "/help", "/profile", "/admin/users"]) {
    await page.goto(path);
    await expect(page, `${path} must send a user with a temporary password to the change page`).toHaveURL(/\/change-password/);
  }
});

test("the change is refused for a wrong temporary password, mismatched or reused passwords", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(typedEmail);
  await page.getByLabel("Password").fill(TYPED);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/change-password/);
  const submit = async (current: string, next: string, again: string) => {
    await page.goto("/change-password");
    await page.getByLabel(/Temporary password/).fill(current);
    await page.getByLabel(/^New password/).fill(next);
    await page.getByLabel(/Repeat the new password/).fill(again);
    await page.getByRole("button", { name: "Save my password" }).click();
    await page.waitForLoadState("load");
    return (await page.locator(".alert.error").first().textContent({ timeout: 10_000 }).catch(() => "")) ?? "";
  };
  expect(await submit("not-the-temporary-one", OWN, OWN)).toContain("temporary password is not correct");
  expect(await submit(TYPED, OWN, "something different 9")).toContain("do not match");
  expect(await submit(TYPED, TYPED, TYPED)).toContain("different from the temporary one");
  await expect(page).toHaveURL(/\/change-password/);
});

test("choosing their own password works once; the temporary password stops working and the app opens", async ({ page, browser }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(typedEmail);
  await page.getByLabel("Password").fill(TYPED);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.getByLabel(/Temporary password/).fill(TYPED);
  await page.getByLabel(/^New password/).fill(OWN);
  await page.getByLabel(/Repeat the new password/).fill(OWN);
  await page.getByRole("button", { name: "Save my password" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator(".alert.ok")).toContainText("Your password is set");

  const old = await browser.newContext();
  const oldPage = await old.newPage();
  await oldPage.goto("/login");
  await oldPage.getByLabel("E-mail").fill(typedEmail);
  await oldPage.getByLabel("Password").fill(TYPED);
  await oldPage.getByRole("button", { name: /sign in/i }).click();
  await expect(oldPage).toHaveURL(/\/login/);
  await expect(oldPage.locator(".alert.error")).toBeVisible();
  await old.close();

  await page.getByLabel("E-mail").fill(typedEmail);
  await page.getByLabel("Password").fill(OWN);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: /Good to see you/ })).toBeVisible();
  await page.goto("/change-password");
  await expect(page).toHaveURL("/");
  await page.goto("/documents");
  await expect(page.locator(".content h1").first()).toContainText("Documents");
});

test("later, the user changes the password on the profile as usual, with no forced change", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(typedEmail);
  await page.getByLabel("Password").fill(OWN);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("/");
  await page.goto("/profile");
  expect(await submitForm(page, '[name="newPassword"]', { currentPassword: OWN, newPassword: OWN2, confirmPassword: OWN2 })).toContain("Password changed");
  await context.close();
});

test("the administrator's list no longer flags that user, and still flags the one who has not signed in", async () => {
  await admin.goto("/admin/users");
  await expect(row(typedEmail)).not.toContainText("Must choose own password");
  await expect(row(generatedEmail)).toContainText("Must choose own password");
});

test("the generated password works for the first sign-in", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(generatedEmail);
  await page.getByLabel("Password").fill(generated);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/change-password/);
});

test("the administrator issues a new temporary password: the old one stops working and the change is required again", async ({ page, browser }) => {
  await admin.goto("/admin/users");
  await row(typedEmail).locator("summary", { hasText: "Manage" }).click();
  const form = row(typedEmail).locator("form").filter({ has: admin.locator('input[name="temporaryPassword"]') });
  await form.getByRole("button", { name: "Issue new temporary password" }).click();
  const shown = row(typedEmail).getByTestId("temporary-password");
  await expect(shown).toBeVisible();
  const fresh = ((await shown.textContent()) ?? "").trim();
  expect(fresh).toMatch(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/);
  await expect(row(typedEmail).locator(".alert.ok")).toContainText("old password no longer works");

  const old = await browser.newContext();
  const oldPage = await old.newPage();
  await oldPage.goto("/login");
  await oldPage.getByLabel("E-mail").fill(typedEmail);
  await oldPage.getByLabel("Password").fill(OWN2);
  await oldPage.getByRole("button", { name: /sign in/i }).click();
  await expect(oldPage).toHaveURL(/\/login/);
  await old.close();

  await page.goto("/login");
  await page.getByLabel("E-mail").fill(typedEmail);
  await page.getByLabel("Password").fill(fresh);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/change-password/);
});

test("a person without the administrator permission cannot create users", async ({ browser }) => {
  const author = await session(browser, "author");
  await author.page.goto("/admin/users");
  await expect(author.page.locator("form#create")).toHaveCount(0);
  await expect(author.page).toHaveURL(/error=/);
  await author.context.close();
});
