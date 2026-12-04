import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/** Suppliers (SUP): register, request approval, the agreement gate, evaluation, vendor list. */
test.describe.configure({ mode: "serial" });

let scm: Page, qa: Page, evaluator: Page, url = "";
const name = `Steri Services ${unique()}`;

test.beforeAll(async ({ browser }) => {
  scm = (await session(browser, "author")).page;
  qa = (await session(browser, "approver")).page;
  evaluator = (await session(browser, "checker")).page;
});
test.afterAll(async () => {
  for (const p of [scm, qa, evaluator]) await p.context().close();
});

test("only purchasing sees the register form; everyone else sees the vendor list", async () => {
  await scm.goto("/suppliers");
  await expect(scm.getByText("Register a supplier")).toBeVisible();
  await evaluator.goto("/suppliers");
  await expect(evaluator.getByText("Register a supplier")).toHaveCount(0);
});

test("purchasing registers a class A supplier and requests approval for EtO sterilization", async () => {
  await scm.goto("/suppliers");
  await submitForm(scm, '[name="erpCode"]', { name, erpCode: `V-E2E-${Date.now()}`, classCode: "A", classRationale: "Sterilizes finished product" });
  url = new URL(scm.url()).pathname;
  expect(url).toMatch(/^\/suppliers\/[0-9a-f-]{36}$/);
  expect(await submitForm(scm, '[name="scopeKey"]', { scopeKey: "eto_sterilization" })).toContain("Approval requested");
});

test("approval is blocked until an effective quality agreement covers the scope", async () => {
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="action"][value="approve"]', {}, "approver")).toContain("No effective quality agreement");
});

test("purchasing drafts the agreement; QA makes it effective with a signature; QA then approves the supplier", async () => {
  await scm.goto(url);
  expect(await submitForm(scm, '[name="reference"]', { title: "EtO quality agreement", reference: "QAG-E2E-01", scopeKeys: "eto_sterilization" })).toContain("Agreement drafted");
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="mode"][value="effective"]', { effectiveDate: "2026-12-01" }, "approver")).toContain("Agreement effective");
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="action"][value="approve"]', {}, "approver")).toContain("Approved.");
});

test("the evaluator signs a weighted evaluation; the vendor list shows approval, agreement review and score", async () => {
  await evaluator.goto(url);
  const banner = await submitForm(evaluator, '[name="period"]', { period: "FY 2026-27", score_quality: "90", score_timeliness: "80", score_financial_terms: "70", score_certifications: "100", score_goodwill: "90", outcome: "acceptable" }, "checker");
  expect(banner).toContain("Evaluation signed");
  await scm.goto("/suppliers");
  const row = (await scm.locator("tr, li").filter({ hasText: name }).first().innerText()).replace(/\s+/g, " ");
  expect(row).toMatch(/Approved/);
  expect(row).toMatch(/review 2027-12-01/);
  expect(row).toMatch(/FY 2026-27: 89%/);
});
