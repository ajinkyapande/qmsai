import { expect, test, type Page } from "@playwright/test";
import { createEffectiveDocument, passwordOf, session, submitForm, unique } from "./helpers";

/** Training (PEO): an approved SOP assigns training; the trainee takes the test; the trainer verifies. */
test.describe.configure({ mode: "serial" });

let docUrl = "";
let docNumber = "";
let trainer: Page, author: Page;
const title = `E2E Training SOP ${unique()}`;

test.beforeAll(async ({ browser }) => {
  docUrl = await createEffectiveDocument(browser, title);
  trainer = (await session(browser, "trainer")).page;
  author = (await session(browser, "author")).page;
  await trainer.goto(docUrl);
  docNumber = /RGI-SOP-QA-\d+/.exec(await trainer.locator(".content").innerText())?.[0] as string;
});
test.afterAll(async () => {
  await trainer.context().close();
  await author.context().close();
});

/** The row of this test's document in the author's training list. */
const myRow = () => author.locator("tr, li, .task").filter({ hasText: docNumber }).first();

const QUESTIONS = ["TF | Jewellery is removed before gowning. | true | 2", "TF | Shoe covers are put on first. | false | 2", "FILL | Hands are washed and ____ before gowning. | dried | 2"].join("\n");

test("the trainer writes the question bank for the new revision", async () => {
  await trainer.goto(docUrl);
  const banner = await submitForm(trainer, 'textarea[name="questions"]', { questions: QUESTIONS });
  expect(banner).toContain("Saved 3 assessment questions");
});

test("approval assigned training to the author, who sees it under My training", async () => {
  await author.goto("/training");
  await expect(author.locator(".content")).toContainText(docNumber);
  await expect(myRow().locator('a[href^="/training/"]')).toBeVisible();
});

test("a wrong attempt is graded and not passed; the right attempt passes", async () => {
  const attempt = async (answers: { tf1: string; tf2: string; fill: string }) => {
    await author.goto("/training");
    await myRow().locator('a[href^="/training/"]').click();
    await author.waitForURL(/\/training\/[0-9a-f-]{36}/);
    await expect(author.locator('input[name^="q_"]').first()).toBeVisible();
    const names = await author.locator('input[name^="q_"]').evaluateAll((els) => [...new Set(els.map((e) => (e as HTMLInputElement).name))]);
    expect(names).toHaveLength(3);
    await author.locator(`input[type="radio"][name="${names[0]}"][value="${answers.tf1}"]`).check();
    await author.locator(`input[type="radio"][name="${names[1]}"][value="${answers.tf2}"]`).check();
    await author.locator(`input[name="${names[2]}"]`).fill(answers.fill);
    await author.getByLabel(/Password/).fill(passwordOf("author"));
    const navigated = author.waitForEvent("framenavigated", (f) => f === author.mainFrame());
    await author.locator('form:has(input[name="assignmentId"]) button[type="submit"]').click();
    await navigated;
    await author.waitForLoadState("load");
    return (await author.locator(".content").innerText()).replace(/\s+/g, " ");
  };
  expect(await attempt({ tf1: "false", tf2: "false", fill: "wet" })).toMatch(/not passed|2 ?\/ ?6/i);
  expect(await attempt({ tf1: "true", tf2: "false", fill: " Dried " })).toMatch(/passed|6 ?\/ ?6/i);
});

test("the passed test waits in the trainer's queue; the trainee cannot verify their own training", async () => {
  await trainer.goto("/training");
  await expect(trainer.locator(".content")).toContainText("Waiting for my verification");
  await expect(trainer.locator(".content")).toContainText(docNumber);
  await author.goto("/training");
  await expect(author.locator(".content")).not.toContainText("Waiting for my verification");
});

test("the trainer verifies with a signature, and the document shows who verified", async () => {
  await trainer.goto("/training");
  await submitForm(trainer, 'input[name="assignmentId"]', {}, "trainer");
  await trainer.goto(docUrl);
  await expect(trainer.locator(".content")).toContainText("Verified by");
});
