import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/** Design control (DDV): a project from plan to completion, with the completion gate refusing until the file is whole. */
test.describe.configure({ mode: "serial" });

let manager: Page, reviewer: Page, approver: Page, url = "";

test.beforeAll(async ({ browser }) => {
  manager = (await session(browser, "author")).page;
  reviewer = (await session(browser, "checker")).page;
  approver = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [manager, reviewer, approver]) await p.context().close();
});

test("the project manager creates a project with a plan; review points are marked with a star", async () => {
  await manager.goto("/design");
  await submitForm(manager, '[name="intendedUse"]', { name: `E2E Pouch ${unique()}`, intendedUse: "Sterile barrier for steam sterilization", managerUserId: "Asha Author", stages: "Concept\nDesign freeze *", responsibilities: "PM leads", resources: "Lab" });
  url = new URL(manager.url()).pathname;
  expect(url).toMatch(/^\/design\/[0-9a-f-]{36}$/);
  await expect(manager.locator(".content")).toContainText(/RGI-DP-\d+/);
  await expect(manager.locator(".content")).toContainText("review point");
});

test("an input is recorded as a draft and approved with a signature by the approver", async () => {
  await manager.goto(url);
  await submitForm(manager, '[name="requirement"]', { ref: "IN-1", kind: "standard", requirement: "Seal strength per ISO 11607-1", source: "ISO 11607-1" });
  await approver.goto(url);
  expect(await submitForm(approver, 'input[name="kind"][value="input"]', {}, "approver")).toContain("input approved");
  await expect(approver.locator(".content")).toContainText("approved");
});

test("an output must cover an approved input, and is approved with a signature", async () => {
  await manager.goto(url);
  const inputId = await manager.locator('input[name="covers"]').first().getAttribute("value");
  await submitForm(manager, '[name="acceptanceCriteria"]', { ref: "OUT-1", description: "Specification", documentRef: "SPEC-1", acceptanceCriteria: ">= 1.5 N", covers: inputId as string });
  await approver.goto(url);
  expect(await submitForm(approver, 'input[name="kind"][value="output"]', {}, "approver")).toContain("output approved");
});

test("the plan is approved with a signature and development starts", async () => {
  await approver.goto(url);
  expect(await submitForm(approver, 'input[name="action"][value="approve_plan"]', {}, "approver")).toContain("Plan approved");
});

test("completion is refused and lists what is missing", async () => {
  await approver.goto(url);
  const banner = await submitForm(approver, 'input[name="action"][value="complete"]', {}, "approver");
  expect(banner).toContain("without a passing verification");
  expect(banner).toContain("no passing design validation");
  expect(banner).toContain("no design transfer item");
});

test("the reviewer signs a review, a verification and a validation; the manager signs a transfer item", async () => {
  await reviewer.goto(url);
  const participant = await reviewer.locator('input[name="participants"]').first().getAttribute("value");
  expect(await submitForm(reviewer, 'input[name="kind"][value="review"]', { stage: "Design freeze", decision: "proceed", participants: participant as string, findings: "Design frozen" }, "checker")).toContain("Recorded");
  const inputId = await reviewer.locator('select[name="inputId"] option').first().getAttribute("value");
  expect(await submitForm(reviewer, 'input[name="kind"][value="verification"]', { inputId: inputId as string, method: "Peel test", criteria: ">= 1.5 N", sampleRationale: "n=30 from three lots", protocolRef: "VP-1", reportRef: "VR-1", performedOn: "2026-12-01", passed: "yes", summary: "pass" }, "checker")).toContain("Recorded");
  expect(await submitForm(reviewer, 'input[name="kind"][value="validation"]', { representativeProduct: "First production lot", rationale: "Worst-case size", reportRef: "VAL-1", performedOn: "2026-12-01", passed: "yes", summary: "fit for use" }, "checker")).toContain("Recorded");
  await manager.goto(url);
  expect(await submitForm(manager, 'input[name="kind"][value="transfer"]', { item: "Work instruction issued", passed: "yes", notes: "ok" }, "author")).toContain("Recorded");
});

test("the project completes and the traceability table shows the input, its output and a passed verification", async () => {
  await approver.goto(url);
  expect(await submitForm(approver, 'input[name="action"][value="complete"]', {}, "approver")).toContain("Design project completed");
  const text = (await approver.locator(".content").innerText()).replace(/\s+/g, " ");
  expect(text).toContain("Traceability");
  expect(text).toMatch(/IN-1.*OUT-1.*passed/);
});

test("a design change can still be proposed after completion", async () => {
  await manager.goto(url);
  expect(await submitForm(manager, '[name="significance"]', { description: "Thicker film", significance: "Affects barrier", effectDelivered: "None", effectRisk: "Reviewed", needsVerification: "yes", needsValidation: "no" })).toContain("proposed");
});
