import { expect, test, type Page } from "@playwright/test";
import { session, submitForm } from "./helpers";

/** Nonconformance and CAPA (QEV): evaluate, disposition (rework), mandatory CAPA, re-verification, close; CAPA to closure. */
test.describe.configure({ mode: "serial" });

let author: Page, qa: Page, owner: Page, head: Page, nc = "", capa = "";

test.beforeAll(async ({ browser }) => {
  author = (await session(browser, "author")).page;
  qa = (await session(browser, "checker")).page;
  owner = (await session(browser, "reviewer")).page;
  head = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [author, qa, owner, head]) await p.context().close();
});

test("any user raises a major NCR and it gets an RGI-NCR number", async () => {
  await author.goto("/quality");
  const banner = await submitForm(author, '[name="product"]', { description: "Seal width below specification (e2e)", stage: "in_process", product: "Pouch 100x200", lotRef: "L-E2E", quantity: "500 pcs", department: "Production", severityCode: "MAJOR" });
  nc = new URL(author.url()).pathname;
  expect(nc).toMatch(/^\/quality\/nc\/[0-9a-f-]{36}$/);
  expect(banner + (await author.locator(".content").innerText())).toMatch(/RGI-NCR-\d+/);
});

test("evaluation needs the right password; then QA signs it", async () => {
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="evaluate"]', { investigationNeeded: "yes", password: "wrong-password" })).toContain("password was not accepted");
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="evaluate"]', { investigationNeeded: "yes" }, "checker")).toContain("Evaluation signed");
});

test("rework is refused without an approved procedure, then dispositioned with one", async () => {
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="disposition"]', { disposition: "rework", regulatoryConfirmed: "no" }, "checker")).toContain("approved procedure");
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="disposition"]', { disposition: "rework", regulatoryConfirmed: "no", reworkProcedure: "RGI-SOP-PRD-010" }, "checker")).toContain("Disposition signed");
});

test("closing is blocked until the mandatory CAPA exists, then until the rework is re-verified", async () => {
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="close"]', {}, "checker")).toContain("needs a CAPA");
  await qa.goto(nc);
  await submitForm(qa, '[name="problem"]', { kind: "corrective", ownerUserId: "Ravi Reviewer", problem: "Seal width below specification on line 2" });
  capa = new URL(qa.url()).pathname;
  expect(capa).toMatch(/^\/quality\/capa\/[0-9a-f-]{36}$/);
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="close"]', {}, "checker")).toContain("re-verification");
});

test("QA records the re-verification and closes the NCR with a signature", async () => {
  await qa.goto(nc);
  expect(await submitForm(qa, '[name="passed"]', { result: "Peel test 2.1 N/15 mm", passed: "yes" })).toContain("Re-verification recorded");
  await qa.goto(nc);
  expect(await submitForm(qa, 'input[name="action"][value="close"]', {}, "checker")).toContain("Nonconformance closed");
});

test("the CAPA owner cannot submit a plan without a root cause; then records it, plans an action and submits", async () => {
  await owner.goto(capa);
  expect(await submitForm(owner, 'input[name="action"][value="submit_plan"]')).toContain("root-cause analysis first");
  await owner.goto(capa);
  expect(await submitForm(owner, '[name="rootCause"]', { method: "5_why", rootCause: "Sealing jaw wear not monitored" })).toContain("Root cause saved");
  await owner.goto(capa);
  expect(await submitForm(owner, '[name="dueDate"]', { description: "Add weekly jaw wear check", ownerUserId: "Ravi Reviewer", dueDate: "2027-01-31" })).toContain("Action added");
  await owner.goto(capa);
  expect(await submitForm(owner, 'input[name="action"][value="submit_plan"]')).toContain("Plan submitted");
});

test("QA approves the plan; the owner completes the action and the implementation", async () => {
  await qa.goto(capa);
  expect(await submitForm(qa, 'input[name="action"][value="approve_plan"]', {}, "checker")).toContain("Plan approved");
  await owner.goto(capa);
  const actionId = await owner.locator('input[name="actionId"]').first().getAttribute("value");
  expect(await submitForm(owner, `input[name="actionId"][value="${actionId}"]`, { evidence: "Check added to PM schedule" })).toContain("Action completed");
  await owner.goto(capa);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  expect(await submitForm(owner, 'input[name="action"][value="complete"]', { checkDue: yesterday })).toContain("effectiveness check scheduled");
});

test("QA confirms effectiveness but cannot close; the QA Head closes the CAPA with a signature", async () => {
  await qa.goto(capa);
  expect(await submitForm(qa, 'input[name="action"][value="effective"]', { note: "No seal rejects for 3 months" }, "checker")).toContain("Effectiveness confirmed");
  await qa.goto(capa);
  await expect(qa.getByText("Close CAPA")).toHaveCount(0);
  await head.goto(capa);
  expect(await submitForm(head, 'input[name="action"][value="close"]', {}, "approver")).toContain("CAPA closed");
});
