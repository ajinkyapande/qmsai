import { expect, test, type Page } from "@playwright/test";
import { createDraft, passwordOf, session, signIn, submitForm } from "./helpers";

/** How problems are shown: next to the field they are about, in plain sentences, and long lists scroll inside the page. */
test.describe.configure({ mode: "serial" });

let author: Page, checker: Page, approver: Page, reviewer: Page;
let docUrl = "";

test.beforeAll(async ({ browser }) => {
  author = (await session(browser, "author")).page;
  checker = (await session(browser, "checker")).page;
  approver = (await session(browser, "approver")).page;
  reviewer = (await session(browser, "reviewer")).page;
});
test.afterAll(async () => {
  for (const p of [author, checker, approver, reviewer]) await p.context().close();
});

const INTERNAL = /permission_denied|gate failed|missing permission|[a-z]+\.[a-z_]+\.[a-z_]+|constraint|undefined|\bnull\b|ZodError/;

test("a wrong password is reported under the password field, with no banner at the top", async () => {
  await approver.goto("/policy");
  const form = approver.locator("form").filter({ has: approver.locator('[name="statement"]') }).first();
  await form.locator('[name="statement"]').fill("A policy that will not be published");
  await form.locator('[name="password"]').fill("not-my-password");
  await form.locator('button[type="submit"]').click();
  await approver.waitForLoadState("load");
  const note = approver.locator(".field-error");
  await expect(note).toHaveCount(1);
  await expect(note).toContainText("Your password was not accepted");
  await expect(note).toHaveText(/^[A-Z].*\.$/);
  await expect(approver.locator('.content [name="password"]').first()).toHaveAttribute("aria-invalid", "true");
  await expect(approver.locator(".alert.error")).toHaveCount(0);
  expect(await note.evaluate((n) => n.previousElementSibling?.querySelector("input")?.getAttribute("name"))).toBe("password");
});

test("returning a document without a reason is reported under the Reason field", async () => {
  docUrl = await createDraft(author, "Inline error check SOP");
  await submitForm(author, 'input[name="action"][value="submit"]', {}, "author");
  await checker.goto(docUrl);
  const form = checker.locator("form").filter({ has: checker.locator('input[name="action"][value="return"]') }).first();
  await form.locator('button[type="submit"]').click();
  await checker.waitForLoadState("load");
  const note = checker.locator(".field-error");
  await expect(note).toHaveCount(1);
  await expect(note).toHaveText(/^Please give a reason\.$/);
  await expect(checker.locator('[aria-invalid="true"]')).toHaveCount(1);
  await expect(checker.locator(".alert.error")).toHaveCount(0);
});

test("typing in the field clears its error note", async () => {
  await checker.locator('[aria-invalid="true"]').fill("x");
  await expect(checker.locator(".field-error")).toHaveCount(0);
  await expect(checker.locator('[aria-invalid="true"]')).toHaveCount(0);
});

test("a review that needs a revision asks, beside the comment box, what needs to change", async () => {
  await approver.goto(docUrl);
  const checked = await checker.goto(docUrl).then(() => submitForm(checker, 'input[name="action"][value="check"]', {}, "checker"));
  expect(checked.length).toBeGreaterThanOrEqual(0);
  await approver.goto(docUrl);
  await submitForm(approver, 'input[name="action"][value="approve"]', {}, "approver");
  await reviewer.goto(docUrl);
  const form = reviewer.locator("form").filter({ has: reviewer.locator('select[name="outcome"]') }).first();
  await form.locator('select[name="outcome"]').selectOption("revision_needed");
  await form.locator('[name="password"]').fill(passwordOf("reviewer"));
  await form.locator('button[type="submit"]').click();
  await reviewer.waitForLoadState("load");
  await expect(reviewer.locator(".field-error")).toHaveText(/^Please say what needs to change\.$/);
});

test("a problem that is not about one field is a plain sentence, never an internal message", async () => {
  await author.goto("/documents?error=" + encodeURIComponent('"approve" refused (permission_denied): missing permission doc.revision.approve'));
  const banner = author.locator(".alert.error");
  await expect(banner).toHaveText("You do not have permission to do this. Ask your administrator if you need it.");
  await author.goto("/documents?error=" + encodeURIComponent("gate failed: mgt.change.closure"));
  await expect(author.locator(".alert.error")).toHaveText("Complete or cancel every action before the change can be closed.");
  await author.goto("/documents?error=" + encodeURIComponent('duplicate key value violates unique constraint "uq_doc_number"'));
  await expect(author.locator(".alert.error")).toHaveText("That already exists. Please use a different value.");
  await author.goto("/documents?error=" + encodeURIComponent("TypeError: Cannot read properties of undefined (reading 'x')"));
  await expect(author.locator(".alert.error")).toContainText("Something went wrong");
  for (const bad of ["permission_denied", "gate failed", "missing permission", "constraint", "undefined"]) await expect(author.locator(".content")).not.toContainText(bad);
});

test("an error from a validation library names the field in words and never shows a path", async () => {
  const issues = JSON.stringify([{ code: "too_small", path: ["targetDate"], message: "Too small" }]);
  await author.goto("/changes?error=" + encodeURIComponent(issues));
  await expect(author.locator(".alert.error, .field-error")).toHaveText("Please fill in target date.");
  await author.goto("/changes?error=" + encodeURIComponent(JSON.stringify([{ code: "custom", path: ["fields", "#form-schema"], message: "x" }])));
  await expect(author.locator(".alert.error")).toHaveText("Some of the information is not valid. Please check the form and try again.");
});

test("messages on the sign-in page are plain too", async ({ page }) => {
  await signIn(page, "author", "wrong-password-here");
  await expect(page.locator(".alert.error")).toHaveText("The e-mail or password is not correct. Please try again.");
});

test("no refusal anywhere shows internal wording (sampled across the modules)", async () => {
  for (const path of ["/changes", "/quality", "/complaints", "/suppliers", "/production", "/design", "/validation", "/equipment"]) {
    await author.goto(`${path}?error=${encodeURIComponent("gate failed: ops.batch.release")}`);
    const text = (await author.locator(".content").innerText()).replace(/\s+/g, " ");
    expect(text, path).not.toMatch(INTERNAL);
  }
});

test.describe("long lists scroll inside the page", () => {
  test("registers keep their height and scroll, with a header that stays in view", async () => {
    for (const path of ["/documents", "/quality", "/equipment", "/production", "/validation", "/complaints"]) {
      await author.goto(path);
      const regions = author.locator(".scroll-region");
      expect(await regions.count(), path).toBeGreaterThan(0);
      const first = regions.first();
      expect(await first.evaluate((el) => getComputedStyle(el).overflowY), path).toBe("auto");
      expect(await first.evaluate((el) => parseFloat(getComputedStyle(el).maxHeight) > 200), path).toBe(true);
      expect(await first.locator("thead th").first().evaluate((el) => getComputedStyle(el).position), path).toBe("sticky");
    }
  });

  test("a register that grows past the window scrolls inside, so the page bottom stays reachable", async () => {
    await author.setViewportSize({ width: 1280, height: 600 });
    await author.goto("/documents");
    const region = author.locator(".scroll-region").first();
    await region.evaluate((el) => {
      const body = el.querySelector("tbody") as HTMLElement;
      const row = body.querySelector("tr") as HTMLElement;
      for (let i = 0; i < 60; i++) body.appendChild(row.cloneNode(true)); // simulate a long register in the browser only
    });
    expect(await region.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(await region.evaluate((el) => el.clientHeight <= window.innerHeight * 0.65)).toBe(true);
    await expect(author.getByRole("button", { name: "Sign out" })).toBeInViewport();
  });

  test("long lists such as the user list and notifications are bounded as well", async ({ browser }) => {
    const admin = await session(browser, "admin");
    await admin.page.goto("/admin/users");
    expect(await admin.page.locator("ul.tasks").first().evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
    await admin.context.close();
  });
});
