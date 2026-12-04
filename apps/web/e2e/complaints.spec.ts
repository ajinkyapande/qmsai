import { expect, test, type Page } from "@playwright/test";
import { session, submitForm } from "./helpers";

/** Complaints and regulatory reporting (CUS): log, investigate, decide reportability, report, respond, close. */
test.describe.configure({ mode: "serial" });

let service: Page, qa: Page, ra: Page, url = "", report = "";

test.beforeAll(async ({ browser }) => {
  service = (await session(browser, "author")).page;
  qa = (await session(browser, "checker")).page;
  ra = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [service, qa, ra]) await p.context().close();
});

test("customer service logs a complaint and it gets an RGI-CMP number", async () => {
  await service.goto("/complaints");
  const banner = await submitForm(service, '[name="customer"]', { channel: "email", customer: "City Hospital (e2e)", product: "Sterilization pouch 100x200", lotRef: "L2612", description: "Seal opened during transport", occurredOn: "2026-11-20", awareOn: "2026-11-25" });
  url = new URL(service.url()).pathname;
  expect(url).toMatch(/^\/complaints\/[0-9a-f-]{36}$/);
  expect(banner + (await service.locator(".content").innerText())).toMatch(/RGI-CMP-\d+/);
});

test("an investigation without a root cause is refused; with one QA signs it", async () => {
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="action"][value="investigate"]', { investigated: "yes", rcaMethod: "5_why" }, "checker")).toContain("root-cause");
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="action"][value="investigate"]', { investigated: "yes", rcaMethod: "5_why", rootCause: "Seal temperature drift" }, "checker")).toContain("Investigation signed");
});

test("regulatory affairs decides it is reportable with a signature, and a report is created with its deadline", async () => {
  await ra.goto(url);
  const banner = await submitForm(ra, '[name="rationale"]', { q_harm: "yes", q_recurrence: "yes", reportable: "yes", reportTypes: "demo_serious", rationale: "Possible non-sterile use" }, "approver");
  expect(banner).toMatch(/Reports created: RGI-VIG-\d+/);
  await ra.goto(url);
  report = (await ra.locator('a[href^="/complaints/reports/"]').first().getAttribute("href")) as string;
  await ra.goto(report);
  await expect(ra.locator(".content")).toContainText("due 2026-12-10");
});

test("the complaint cannot close until the report is submitted", async () => {
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="action"][value="close"]', {}, "checker")).toContain("not submitted yet");
});

test("regulatory affairs submits the report with proof; QA records the customer response and closes", async () => {
  await ra.goto(report);
  expect(await submitForm(ra, 'input[name="action"][value="submit"]', { submittedOn: "2026-12-05", authorityRef: "DEMO-123", proof: "Portal receipt" }, "approver")).toContain("Report submitted");
  await qa.goto(url);
  expect(await submitForm(qa, '[name="respondedOn"]', { respondedOn: "2026-12-07", summary: "Replacement sent" })).toContain("Response recorded");
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="action"][value="close"]', {}, "checker")).toContain("Complaint closed");
});
