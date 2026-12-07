import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/**
 * When a form is refused: the problem is shown at the field it is about (or just above the form's button), the
 * sentence is plain and friendly, and everything the person typed is still there, so nothing is typed twice.
 */
test.describe.configure({ mode: "serial" });

let author: Page, reviewer: Page, admin: Page;
test.beforeAll(async ({ browser }) => {
  author = (await session(browser, "author")).page;
  reviewer = (await session(browser, "reviewer")).page;
  admin = (await session(browser, "admin")).page;
});
test.afterAll(async () => {
  for (const p of [author, reviewer, admin]) await p.context().close();
});

const supplierForm = (page: Page) => page.locator("form").filter({ has: page.locator('[name="erpCode"]') }).first();

test("a supplier with a class but no reason: the note is under 'Why this class' and every typed value stays", async () => {
  const name = `Steri Services ${unique()}`;
  await author.goto("/suppliers");
  const form = supplierForm(author);
  await form.locator('[name="name"]').fill(name);
  await form.locator('[name="erpCode"]').fill(`V-MEM-${Date.now()}`);
  await form.locator('[name="contact"]').fill("Plant manager, +91 20 5550 1234");
  await form.locator('[name="classCode"]').selectOption("A");
  await form.locator('button[type="submit"]').click();
  await author.waitForLoadState("load");
  const note = author.locator(".field-error");
  await expect(note).toHaveCount(1);
  await expect(note).toHaveText("Please explain why this class was chosen.");
  // The note sits right under the field it is about, not at the top of the page.
  expect(await note.evaluate((n) => n.previousElementSibling?.querySelector("input, select, textarea")?.getAttribute("name"))).toBe("classRationale");
  await expect(author.locator(".alert.error")).toHaveCount(0);
  await expect(author.locator('[name="classRationale"]')).toBeFocused();
  // Nothing has to be typed again.
  const again = supplierForm(author);
  await expect(again.locator('[name="name"]')).toHaveValue(name);
  await expect(again.locator('[name="contact"]')).toHaveValue("Plant manager, +91 20 5550 1234");
  await expect(again.locator('[name="classCode"]')).toHaveValue("A");
  await expect(again.locator('[name="erpCode"]')).not.toHaveValue("");
  // The address shows no internal wording either.
  expect(decodeURIComponent(author.url())).toContain("error=Please explain why this class was chosen.");
});

test("giving the missing reason then saves the supplier, and the values are not kept afterwards", async () => {
  const form = supplierForm(author);
  await form.locator('[name="classRationale"]').fill("Sterilizes finished product by ethylene oxide");
  await form.locator('button[type="submit"]').click();
  await author.waitForURL(/\/suppliers\/[0-9a-f-]{36}/);
  await author.goto("/suppliers?error=" + encodeURIComponent("Please explain why this class was chosen."));
  await expect(supplierForm(author).locator('[name="name"]')).toHaveValue("");
});

test("a measuring instrument without its range: the note is at the range field and the form keeps what was typed", async () => {
  await reviewer.goto("/equipment");
  const form = reviewer.locator("form").filter({ has: reviewer.locator('[name="accuracy"]') }).first();
  await form.locator('[name="name"]').fill("Seal strength tester ST-02");
  await form.locator('[name="kind"]').selectOption("measuring");
  await form.locator('[name="location"]').fill("QC laboratory");
  await form.locator('[name="manufacturer"]').fill("Testwell Instruments");
  await form.locator('[name="responsibleUserId"]').selectOption({ label: "Chetan Checker" });
  await form.locator('[name="calibrationMonths"]').fill("12");
  await form.locator('[name="calibrationDue"]').fill("2027-06-30");
  await form.locator('button[type="submit"]').click();
  await reviewer.waitForLoadState("load");
  const note = reviewer.locator(".field-error");
  await expect(note).toHaveCount(1);
  await expect(note).toHaveText("A measuring instrument needs its range and required accuracy.");
  expect(await note.evaluate((n) => n.previousElementSibling?.querySelector("input")?.getAttribute("name"))).toBe("range");
  await expect(reviewer.locator(".alert.error")).toHaveCount(0);
  const again = reviewer.locator("form").filter({ has: reviewer.locator('[name="accuracy"]') }).first();
  await expect(again.locator('[name="name"]')).toHaveValue("Seal strength tester ST-02");
  await expect(again.locator('[name="kind"]')).toHaveValue("measuring");
  await expect(again.locator('[name="manufacturer"]')).toHaveValue("Testwell Instruments");
  await expect(again.locator('[name="calibrationDue"]')).toHaveValue("2027-06-30");
});

test("a problem that is not about one field is shown just above the form's button, with the values kept", async () => {
  await author.goto("/design");
  await submitForm(author, '[name="intendedUse"]', { name: `Memory check ${unique()}`, intendedUse: "Sterile barrier", managerUserId: "Asha Author", stages: "Concept\nDesign freeze *", responsibilities: "PM", resources: "Lab" });
  const project = new URL(author.url()).pathname;
  const addInput = async (ref: string) => {
    await author.goto(project);
    const f = author.locator("form").filter({ has: author.locator('[name="requirement"]') }).first();
    await f.locator('[name="ref"]').fill(ref);
    await f.locator('[name="kind"]').selectOption("standard");
    await f.locator('[name="requirement"]').fill("Seal strength per ISO 11607-1");
    await f.locator('[name="source"]').fill("ISO 11607-1");
    await f.locator('button[type="submit"]').click();
    await author.waitForLoadState("load");
  };
  await addInput("IN-1");
  await addInput("IN-1"); // the same reference twice is refused
  const note = author.locator(".field-error");
  await expect(note).toHaveCount(1);
  await expect(note).toHaveText(/^That already exists\./);
  expect(await note.evaluate((n) => n.nextElementSibling?.matches('button[type="submit"]'))).toBe(true);
  await expect(author.locator(".alert.error")).toHaveCount(0);
  const f = author.locator("form").filter({ has: author.locator('[name="requirement"]') }).first();
  await expect(f.locator('[name="ref"]')).toHaveValue("IN-1");
  await expect(f.locator('[name="requirement"]')).toHaveValue("Seal strength per ISO 11607-1");
});

test("a page opened with an error but no remembered form still shows the message as a banner", async () => {
  await author.goto("/documents?error=" + encodeURIComponent("Please give a reason."));
  await expect(author.locator(".alert.error, .field-error").first()).toHaveText("Please give a reason.");
});

test("the create-user form keeps what the administrator typed when it is refused", async () => {
  await admin.goto("/admin/users");
  const f = admin.locator("form#create");
  await f.getByLabel("Name", { exact: true }).fill("Kept Values");
  await f.getByLabel("E-mail").fill("author@qms-demo.example"); // already exists
  await f.getByLabel(/Temporary password/).fill("Welcome-to-QMS-2027");
  await f.getByLabel("Checker", { exact: true }).check();
  await f.getByRole("button", { name: "Create user" }).click();
  await expect(f.locator(".alert.error")).toContainText("already exists");
  await expect(f.getByLabel("Name", { exact: true })).toHaveValue("Kept Values");
  await expect(f.getByLabel("E-mail")).toHaveValue("author@qms-demo.example");
  await expect(f.getByLabel(/Temporary password/)).toHaveValue("Welcome-to-QMS-2027");
  await expect(f.getByLabel("Checker", { exact: true })).toBeChecked();
});
