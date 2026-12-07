import { expect, test, type Page } from "@playwright/test";
import { session } from "./helpers";

/** Users page: roles grouped by area with select-all, and deleting a user who never did anything. */
test.describe.configure({ mode: "serial" });

let admin: Page;
const stamp = Date.now().toString(36).slice(-5);
const email = `delete.me.${stamp}@qms-demo.example`;

test.beforeAll(async ({ browser }) => {
  admin = (await session(browser, "admin")).page;
});
test.afterAll(async () => {
  await admin.context().close();
});

const create = () => admin.locator("form#create");
const row = (e: string) => admin.locator("li.user-row").filter({ hasText: e });

test("roles are grouped by area, in the order of the quality system, with every role listed once", async () => {
  await admin.goto("/admin/users");
  const areas = await create().locator("fieldset.role-group > legend").evaluateAll((els) => els.map((e) => (e.childNodes[0]?.textContent ?? "").trim()));
  expect(areas).toEqual(["Administration", "Documents", "Training", "Change control", "Quality system", "Quality events", "Complaints and notices", "Suppliers", "Equipment", "Validation", "Production", "Design"]);
  expect(await create().locator('input[name="roleKeys"]').count()).toBe(52);
  expect(await create().locator('fieldset[data-area="Production"] input[name="roleKeys"]').count()).toBe(3);
  await expect(create().locator('fieldset[data-area="Documents"]').getByLabel("Approver", { exact: true })).toBeVisible();
});

test("hovering a role shows the permissions it holds", async () => {
  await admin.goto("/admin/users");
  await expect(create().locator("label.check", { hasText: "Approver" }).first()).toHaveAttribute("title", /doc\.revision\.approve/);
  await expect(create().locator("label.check", { hasText: "Staff (trained on SOPs)" })).toHaveAttribute("title", /No permissions of its own/);
});

test("'Select all roles' ticks every role, 'Clear all' unticks them, and an area can be ticked on its own", async () => {
  await admin.goto("/admin/users");
  const boxes = create().locator('input[name="roleKeys"]');
  await create().getByRole("button", { name: "Select all roles" }).click();
  expect(await boxes.evaluateAll((els) => els.every((e) => (e as HTMLInputElement).checked))).toBe(true);
  await create().getByRole("button", { name: "Clear all" }).click();
  expect(await boxes.evaluateAll((els) => els.some((e) => (e as HTMLInputElement).checked))).toBe(false);
  await create().locator('fieldset[data-area="Production"]').getByRole("button", { name: "select all" }).click();
  expect(await create().locator('fieldset[data-area="Production"] input:checked').count()).toBe(3);
  expect(await create().locator('input[name="roleKeys"]:checked').count()).toBe(3);
  await create().locator('fieldset[data-area="Production"]').getByRole("button", { name: "clear" }).click();
  expect(await create().locator('input[name="roleKeys"]:checked').count()).toBe(0);
});

test("the Manage section of a user also groups the roles and can select all of them", async () => {
  await admin.goto("/admin/users");
  const author = row("author@qms-demo.example");
  await author.locator("summary", { hasText: "Manage" }).click();
  const picker = author.locator("form").filter({ has: admin.locator('[name="reason"]') }).locator(".role-picker");
  expect(await picker.locator("fieldset.role-group").count()).toBeGreaterThanOrEqual(8);
  await picker.getByRole("button", { name: "Select all roles" }).click();
  expect(await picker.locator('input[name="roleKeys"]:not(:checked)').count()).toBe(0);
});

test("a user who never did anything can be deleted, with a reason; the address can then be used again", async () => {
  await admin.goto("/admin/users");
  await create().getByLabel("Name", { exact: true }).fill("Delete Me");
  await create().getByLabel("E-mail").fill(email);
  await create().getByRole("button", { name: "Create user" }).click();
  await expect(create().getByTestId("temporary-password")).toBeVisible();
  await admin.goto("/admin/users");
  await expect(row(email)).toContainText("Delete Me");
  await row(email).locator("summary", { hasText: "Manage" }).click();
  await row(email).locator("summary", { hasText: "Delete this user" }).click();
  await expect(row(email)).toContainText("Only possible for someone who has never done anything");
  const form = row(email).locator("form").filter({ has: admin.locator('button.danger:has-text("Delete user permanently")') });
  await form.getByLabel("Reason for deleting").fill("Created by mistake");
  await form.getByRole("button", { name: "Delete user permanently" }).click();
  await admin.waitForLoadState("load");
  await expect(admin.locator(".alert.ok")).toHaveText("User deleted.");
  await expect(row(email)).toHaveCount(0);
  await admin.goto("/admin/users");
  await create().getByLabel("Name", { exact: true }).fill("Delete Me Again");
  await create().getByLabel("E-mail").fill(email);
  await create().getByRole("button", { name: "Create user" }).click();
  await expect(create().getByTestId("temporary-password")).toBeVisible();
});

test("a user with history cannot be deleted: a friendly message explains and the user stays", async () => {
  await admin.goto("/admin/users");
  const author = row("author@qms-demo.example");
  await author.locator("summary", { hasText: "Manage" }).click();
  await author.locator("summary", { hasText: "Delete this user" }).click();
  const form = author.locator("form").filter({ has: admin.locator('button.danger:has-text("Delete user permanently")') });
  await form.getByLabel("Reason for deleting").fill("Cleanup");
  await form.getByRole("button", { name: "Delete user permanently" }).click();
  await admin.waitForLoadState("load");
  await expect(admin.locator(".field-error, .alert.error").first()).toHaveText("This user has history in the system, so they cannot be deleted. Disable the user instead, which keeps the record of what they did.");
  await expect(row("author@qms-demo.example")).toHaveCount(1);
});

test("the administrator's own row has no delete section", async () => {
  await admin.goto("/admin/users");
  await expect(row("admin@qms-demo.example").locator("summary", { hasText: "Delete this user" })).toHaveCount(0);
});
