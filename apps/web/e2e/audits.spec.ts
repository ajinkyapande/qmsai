import { expect, test, type Page } from "@playwright/test";
import { session, submitForm } from "./helpers";

/** Internal audit (QEV): planning with independence, checklist, findings, a signed report that raises a CAPA. */
test.describe.configure({ mode: "serial" });

let head: Page, auditor: Page, audit = "";

test.beforeAll(async ({ browser }) => {
  head = (await session(browser, "approver")).page;
  auditor = (await session(browser, "reviewer")).page;
});
test.afterAll(async () => {
  for (const p of [head, auditor]) await p.context().close();
});

const plan = { title: "Document control (e2e)", kind: "planned", plannedDate: "2026-12-15", scope: "SOP lifecycle", clauses: "4.2.4", auditorUserId: "Ravi Reviewer", auditeeDepartment: "QA" };

test("an auditor cannot be an auditee of their own audit", async () => {
  await head.goto("/quality/audits");
  const reviewerId = await head.locator('label:has-text("Ravi Reviewer") input[name="auditeeIds"]').getAttribute("value");
  expect(await submitForm(head, '[name="scope"]', { ...plan, auditeeIds: reviewerId as string })).toContain("cannot be an auditee");
});

test("the QA Head plans the audit with another person as auditee and it gets an RGI-IA number", async () => {
  await head.goto("/quality/audits");
  const authorId = await head.locator('label:has-text("Asha Author") input[name="auditeeIds"]').getAttribute("value");
  const banner = await submitForm(head, '[name="scope"]', { ...plan, auditeeIds: authorId as string });
  audit = new URL(head.url()).pathname;
  expect(audit).toMatch(/^\/quality\/audit\/[0-9a-f-]{36}$/);
  expect(banner + (await head.locator(".content").innerText())).toMatch(/RGI-IA-\d+/);
});

test("the auditor starts the audit with a signed independence declaration, adds a checklist question and answers it", async () => {
  await auditor.goto(audit);
  expect(await submitForm(auditor, 'input[name="action"][value="start"]', {}, "reviewer")).toContain("independence declared");
  await auditor.goto(audit);
  expect(await submitForm(auditor, '[name="question"]', { question: "Are obsolete SOPs withdrawn from points of use?", reference: "4.2.4" })).toContain("Question added");
  await auditor.goto(audit);
  const itemId = await auditor.locator('input[name="itemId"]').first().getAttribute("value");
  expect(await submitForm(auditor, `input[name="itemId"][value="${itemId}"]`, { result: "minor_nc", evidence: "Rev 00 copy found at line 2" })).toContain("Answer recorded");
});

test("a minor NC is recorded, and the signed report raises a CAPA for it", async () => {
  await auditor.goto(audit);
  expect(await submitForm(auditor, '[name="grade"]', { grade: "minor_nc", description: "Obsolete SOP copy at line 2 (e2e)" })).toContain("Finding recorded");
  await auditor.goto(audit);
  const banner = await submitForm(auditor, 'input[name="action"][value="report"]', { summary: "One minor NC on obsolete copies." }, "reviewer");
  expect(banner).toContain("Audit report issued");
  expect(banner).toMatch(/CAPAs raised: RGI-CAPA-\d+/);
});

test("the audit cannot be closed while its CAPA is open", async () => {
  await head.goto(audit);
  expect(await submitForm(head, 'input[name="action"][value="close"]', {}, "approver")).toContain("not closed yet");
});
