import { expect, test, type Page } from "@playwright/test";
import { registerInstrument, session, signIn, submitForm, unique } from "./helpers";

/** Production (OPS) and the lot links: batch record, hard stops, QA release, dispatch, NCR lot hold, recall list. */
test.describe.configure({ mode: "serial" });

let operator: Page, qa: Page, batchUrl = "", lot = "", instrument = "";

test.beforeAll(async ({ browser }) => {
  instrument = await registerInstrument(browser, `E2E seal tester ${unique()}`);
  operator = (await session(browser, "author")).page;
  qa = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [operator, qa]) await p.context().close();
});

const step = (stepKey: string, values: Record<string, string>) =>
  submitForm(operator, `input[name="stepKey"][value="${stepKey}"]`, values, "author");

test("production opens a batch: it gets a lot number and the lot starts in quarantine", async () => {
  await operator.goto("/production");
  const banner = await submitForm(operator, '[name="plannedQuantity"]', { productCode: "POUCH-100X200", plannedQuantity: "5000", unit: "pcs" });
  batchUrl = new URL(operator.url()).pathname;
  expect(batchUrl).toMatch(/^\/production\/[0-9a-f-]{36}$/);
  lot = /RGI-LOT-\d+/.exec(banner)?.[0] as string;
  expect(lot).toBeTruthy();
  await expect(operator.locator(".content")).toContainText(/quarantine/i);
});

test("a step with unregistered equipment is refused (hard stop)", async () => {
  await operator.goto(batchUrl);
  const banner = await step("sealing", { "v:Seal temperature": "170", "v:Dwell time": "1.2", equipment: "RGI-EQ-999" });
  expect(banner).toContain("not in the equipment register");
});

test("a value outside its limit is recorded, flagged as a deviation, and QA is told", async () => {
  await operator.goto(batchUrl);
  const banner = await step("sealing", { "v:Seal temperature": "178", "v:Dwell time": "1.2", equipment: instrument });
  expect(banner).toContain("out of range");
  await expect(operator.locator(".content")).toContainText("Deviations");
});

test("the in-process check, a material lot and completion are recorded", async () => {
  await operator.goto(batchUrl);
  expect(await step("seal_strength", { "v:Seal strength": "2.1", equipment: instrument })).toContain("Step recorded");
  expect(await submitForm(operator, '[name="materialLot"]', { materialLot: "FILM-77", item: "Medical film", quantity: "120", unit: "kg" })).toContain("Material recorded");
  expect(await submitForm(operator, 'input[name="action"][value="complete"]', { producedQuantity: "4900", rejectedQuantity: "100" })).toContain("Batch completed");
});

test("QA cannot release while a deviation is open", async () => {
  await qa.goto(batchUrl);
  const banner = await submitForm(qa, 'input[name="action"][value="release"]', {}, "approver");
  expect(banner).toContain("deviation(s) not resolved");
});

test("the operator has no release form: only QA releases", async () => {
  await operator.goto(batchUrl);
  await expect(operator.locator('input[name="action"][value="release"]')).toHaveCount(0);
});

test("QA resolves the deviation with a decision and an NCR number, then releases with a signature", async () => {
  await qa.goto(batchUrl);
  expect(await submitForm(qa, '[name="deviationId"]', { decision: "Retained samples tested: pass", ncrRef: "RGI-NCR-777" })).toContain("Deviation resolved");
  expect(await submitForm(qa, 'input[name="action"][value="release"]', {}, "approver")).toContain("Batch released");
  await expect(qa.locator(".content")).toContainText(/released/i);
});

test("dispatch is recorded and the customer appears in the traceability list", async () => {
  await operator.goto(batchUrl);
  expect(await submitForm(operator, '[name="customer"]', { customer: "City Hospital", quantity: "3000", shippedOn: "2026-12-05" })).toContain("Dispatch recorded");
  await expect(operator.locator(".content")).toContainText("City Hospital");
});

test("an NCR raised on the released lot puts the lot on hold, and the batch page shows it", async () => {
  await operator.goto("/quality");
  await submitForm(operator, '[name="severityCode"]', { description: "Seal opened in the field (e2e)", stage: "post_delivery", product: "Pouch 100x200", lotRef: lot, severityCode: "MINOR" });
  await expect(operator.locator(".content")).toContainText(/lot released, on hold/);
  await operator.goto(batchUrl);
  await expect(operator.locator(".content")).toContainText("(on hold)");
});

test("a recall for that lot is filled from traceability with the customer that received it", async ({ browser }) => {
  const checker = await browser.newContext();
  const page = await checker.newPage();
  await signIn(page, "checker");
  await page.waitForURL("/");
  await page.goto("/notices");
  await submitForm(page, '[name="customerAction"]', { kind: "recall", products: "Pouch 100x200", lots: lot, reason: "Seal failure (e2e)", customerAction: "Quarantine" });
  const banner = await submitForm(page, 'button:has-text("Fill from traceability")');
  expect(banner).toContain("customer(s) added from traceability");
  await expect(page.locator(".content")).toContainText("City Hospital");
  await checker.close();
});
