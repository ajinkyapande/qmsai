import { expect, test, type Locator, type Page } from "@playwright/test";
import { fillEveryField, session, type Role } from "./helpers";

/**
 * Every field of the main create forms is filled in through the UI, required or not, submitted, and the text that was
 * typed must appear on the page that opens (the saved record). This proves each field is accepted and saved, not only
 * the ones a workflow happens to need.
 */
test.describe.configure({ mode: "serial" });

const pages = new Map<Role, Page>();
test.beforeAll(async ({ browser }) => {
  for (const role of ["author", "checker", "approver", "reviewer", "controller", "admin", "trainer"] as Role[]) pages.set(role, (await session(browser, role)).page);
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close();
});

const form = (page: Page, marker: string): Locator => page.locator("form").filter({ has: page.locator(marker) }).first();

/** Fills every field of the form that contains `marker`, submits, and checks the typed texts are shown on the result page. */
async function fillSubmitAndCheck(role: Role, path: string, marker: string, given: Record<string, string>, options: { notShown?: string[]; expectPath?: RegExp; alsoShown?: string[]; alsoOn?: { path: string; texts: string[] } } = {}): Promise<string> {
  const page = pages.get(role) as Page;
  await page.goto(path);
  const f = form(page, marker);
  const typed = await fillEveryField(f, given);
  const navigated = page.waitForEvent("framenavigated", (fr) => fr === page.mainFrame());
  await f.locator('button[type="submit"]').first().click();
  await navigated;
  await page.waitForLoadState("load");
  await expect(page.locator(".alert.error, .field-error"), `the saved form on ${path} must not be refused`).toHaveCount(0);
  if (options.expectPath) await expect(page).toHaveURL(options.expectPath);
  const text = (await page.locator(".content").innerText()).replace(/\s+/g, " ");
  const missing = Object.entries(typed)
    .filter(([name]) => !(options.notShown ?? []).includes(name))
    .filter(([, v]) => !text.includes(v.split("\n")[0] as string))
    .map(([name]) => name);
  expect(missing, `typed values not shown after saving ${path}`).toEqual([]);
  for (const extra of options.alsoShown ?? []) expect(text, `"${extra}" shown after saving ${path}`).toContain(extra);
  if (options.alsoOn) {
    await page.goto(options.alsoOn.path);
    const other = (await page.locator(".content").innerText()).replace(/\s+/g, " ");
    for (const t of options.alsoOn.texts) expect(other, `"${t}" shown on ${options.alsoOn.path}`).toContain(t);
  }
  return new URL(page.url()).pathname;
}

test("change request: all 8 fields", async () => {
  await fillSubmitAndCheck("author", "/changes", '[name="riskAssessment"]', { typeCode: "PROCESS", impacted: "Pouch sealing\n7.5.6", targetDate: "2027-03-31" }, { expectPath: /\/changes\/[0-9a-f-]{36}/ });
});

test("nonconformance: all 10 fields", async () => {
  await fillSubmitAndCheck("author", "/quality", '[name="severityCode"]', { stage: "in_process", severityCode: "MINOR" }, { expectPath: /\/quality\/nc\//, notShown: ["quantity"] });
});

test("complaint: all 7 fields", async () => {
  await fillSubmitAndCheck("author", "/complaints", '[name="awareOn"]', { occurredOn: "2026-11-20", awareOn: "2026-11-25", channel: "email" }, { expectPath: /\/complaints\/[0-9a-f-]{36}/ });
});

test("supplier: all 5 fields", async () => {
  await fillSubmitAndCheck("author", "/suppliers", '[name="erpCode"]', { classCode: "A", erpCode: `V-FULL-${Date.now()}` }, { expectPath: /\/suppliers\/[0-9a-f-]{36}/ });
});

test("equipment: all 14 fields", async () => {
  await fillSubmitAndCheck("reviewer", "/equipment", '[name="accuracy"]', { kind: "measuring", responsibleUserId: "Chetan Checker", calibrationMonths: "12", calibrationDue: "2027-01-31", maintenanceMonths: "6", maintenanceDue: "2027-02-28" }, { expectPath: /\/equipment\/[0-9a-f-]{36}/ });
});

test("validation item (software): all 12 fields", async () => {
  await fillSubmitAndCheck("reviewer", "/validation", '[name="softwareVersion"]', { kind: "software", ownerUserId: "Ravi Reviewer", intervalMonths: "24", intendedUse: "production", riskClass: "high", equipment: "RGI-EQ-001", parameters: "Seal temperature | 165-175 C" }, { expectPath: /\/validation\/[0-9a-f-]{36}/, notShown: ["parameters"], alsoShown: ["Seal temperature", "165-175 C"] });
});

test("production batch: all 3 fields", async () => {
  await fillSubmitAndCheck("author", "/production", '[name="plannedQuantity"]', { productCode: "POUCH-100X200", plannedQuantity: "1200", unit: "pcs" }, { expectPath: /\/production\/[0-9a-f-]{36}/ });
});

test("design project: all 7 fields", async () => {
  await fillSubmitAndCheck("author", "/design", '[name="intendedUse"]', { managerUserId: "Asha Author", stages: "Concept\nDesign freeze *" }, { expectPath: /\/design\/[0-9a-f-]{36}/ });
});

test("quality objective: all fields", async () => {
  await fillSubmitAndCheck("controller", "/objectives", '[name="ref"]', { ref: `QO-FULL-${Date.now()}`, direction: "higher", target: "95", ownerUserId: "Asha Author", period: "monthly", startDate: "2027-01-01", endDate: "2027-12-31" }, { expectPath: /\/objectives\/[0-9a-f-]{36}/, notShown: ["department"], alsoOn: { path: "/objectives", texts: ["FULL department"] } });
});

test("internal audit plan: all 8 fields", async () => {
  await fillSubmitAndCheck("approver", "/quality/audits", '[name="scope"]', { kind: "planned", plannedDate: "2026-12-15", clauses: "4.2.4", auditorUserId: "Ravi Reviewer", auditeeIds: await auditee(), auditeeDepartment: "QA" }, { expectPath: /\/quality\/audit\// });
});

async function auditee(): Promise<string> {
  const page = pages.get("approver") as Page;
  await page.goto("/quality/audits");
  return (await page.locator('label:has-text("Asha Author") input[name="auditeeIds"]').getAttribute("value")) as string;
}

test("management review plan: all 6 fields", async () => {
  await fillSubmitAndCheck("controller", "/reviews", '[name="periodFrom"]', { plannedDate: "2026-12-20", periodFrom: "2026-01-01", periodTo: "2026-12-31", chairUserId: "Aarti Approver" }, { expectPath: /\/reviews\/[0-9a-f-]{36}/ });
});

test("communication entry: all fields", async () => {
  await fillSubmitAndCheck("controller", "/communications", '[name="summary"]', { occurredOn: "2027-01-10", kind: "meeting" });
});

test("advisory notice: all 6 fields", async () => {
  await fillSubmitAndCheck("checker", "/notices", '[name="customerAction"]', { kind: "recall" }, { expectPath: /\/notices\/[0-9a-f-]{36}/ });
});

test("environment reading: all fields", async () => {
  await fillSubmitAndCheck("reviewer", "/environment", '[name="takenAt"]', { parameterKey: "cr1_temp", value: "21", takenAt: "2027-02-15T09:30" }, { notShown: ["sourceRef"], alsoOn: { path: "/environment/trend?parameter=cr1_temp&from=2027-02-15&to=2027-02-15", texts: ["FULL sourceRef"] } });
});

test("document (SOP): type, department and title; the parent-document box applies to forms only", async () => {
  await fillSubmitAndCheck("author", "/documents", 'input[name="title"]', { typeCode: "SOP", department: "QA", parentDocumentId: "__skip__" }, { expectPath: /\/documents\/[0-9a-f-]{36}/ });
});

test("document (form): every field including its parent document", async () => {
  const page = pages.get("author") as Page;
  await page.goto("/documents");
  const options = await page.locator('select[name="typeCode"] option').evaluateAll((os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, label: o.textContent ?? "" })));
  const formType = options.find((o) => /form/i.test(o.label));
  test.skip(!formType, "this company has no form document type");
  await fillSubmitAndCheck("author", "/documents", 'input[name="title"]', { typeCode: (formType as { value: string }).value, department: "QA" }, { expectPath: /\/documents\/[0-9a-f-]{36}/ });
});
