import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { session, submitForm } from "./helpers";

/**
 * A small company doing real work through the screens, with meaningful data in every module. The administrator creates
 * seven people, each with the roles of a real job; they choose their own passwords at first sign-in; then they write,
 * check, approve, train, buy, calibrate, validate, produce, ship, complain, audit and review. Every tab ends up with
 * data created by the person who would create it, so each role's view can be looked at afterwards.
 */
test.describe.configure({ mode: "serial" });

const DOMAIN = "reachglobal-demo.example";
interface Person { key: string; name: string; roles: string[] }
const PEOPLE: Person[] = [
  { key: "neha", name: "Neha Kulkarni", roles: ["Document controller", "Training administrator", "Management Representative (objectives)", "Management review preparer (MR)", "Communication log", "HR/Admin (organisation)", "Staff (trained on SOPs)"] },
  { key: "rahul", name: "Rahul Deshmukh", roles: ["Author", "Change initiator", "Production (open, record)", "CAPA owner", "May raise nonconformances", "Design project manager", "Staff (trained on SOPs)"] },
  { key: "sunita", name: "Sunita Patil", roles: ["Checker", "QA impact assessor", "QA (NCR & CAPA)", "QA (complaint investigation and closure)", "Supplier evaluator", "Design reviewer (reviews, V&V)", "Advisory notice coordinator", "QC / metrology (calibration)", "Staff (trained on SOPs)"] },
  { key: "anil", name: "Dr. Anil Joshi", roles: ["Approver", "QA Head (change disposition)", "QA Head (critical NCR, CAPA closure, audit programme)", "Top management (quality policy)", "Management review chair (top management)", "QA Head (organisation approval)", "Advisory notice approver", "QA supplier approval", "QA (validation approval)", "Design approver", "QA (deviations, batch release)", "Regulatory affairs (reportability, reports)", "QA (equipment impact assessment, excursion disposition)", "Staff (trained on SOPs)"] },
  { key: "meera", name: "Meera Iyer", roles: ["Periodic reviewer", "Internal auditor (qualified)", "Validation / engineering", "Engineering / maintenance", "Environment monitoring team", "Production impact assessor", "Staff (trained on SOPs)"] },
  { key: "vikram", name: "Vikram Singh", roles: ["Purchase / SCM (suppliers)", "Customer service (complaint logging)", "Staff (trained on SOPs)"] },
  { key: "tara", name: "Tara Nair", roles: ["Trainer", "Staff (trained on SOPs)"] },
];
const emailOf = (p: Person) => `${p.name.toLowerCase().replace(/^dr\. /, "").replace(/ /g, ".")}@${DOMAIN}`;

const PASSWORD_FILE = path.resolve(import.meta.dirname, "../.scenario-passwords.local.json");
const passwords: Record<string, string> = existsSync(PASSWORD_FILE) && process.env.SCENARIO_KEEP === "1" ? JSON.parse(readFileSync(PASSWORD_FILE, "utf8")) : {};
const pages = new Map<string, Page>();
const contexts: BrowserContext[] = [];
const P = (key: string): Page => pages.get(key) as Page;
const pw = (key: string): string => passwords[key] as string;
const person = (key: string): Person => PEOPLE.find((p) => p.key === key) as Person;
const sign = (key: string): Record<string, string> => ({ password: pw(key) });
const text = async (page: Page) => (await page.locator(".content").innerText()).replace(/\s+/g, " ");
const lastPath = (page: Page) => new URL(page.url()).pathname;
/** The value of a checkbox in a group, found by the person's name beside it. */
const boxFor = async (page: Page, group: string, name: string) => (await page.locator(`label:has-text("${name}") input[name="${group}"]`).first().getAttribute("value")) as string;
const row = (page: Page, needle: string): Locator => page.locator("tr, li, .task").filter({ hasText: needle }).first();

test.afterAll(async () => {
  for (const c of contexts) await c.close();
});

// ------------------------------------------------------------------------------------------------ people

test("the administrator creates the seven people with the roles of their jobs", async ({ browser }) => {
  const adminPage = (await session(browser, "admin")).page;
  contexts.push(adminPage.context());
  pages.set("admin", adminPage);
  for (const p of PEOPLE) {
    await adminPage.goto("/admin/users");
    const form = adminPage.locator("form#create");
    await form.getByLabel("Name", { exact: true }).fill(p.name);
    await form.getByLabel("E-mail").fill(emailOf(p));
    for (const role of p.roles) await form.getByLabel(role, { exact: true }).check();
    await form.getByRole("button", { name: "Create user" }).click();
    const shown = form.getByTestId("temporary-password");
    await expect(shown, `${p.name} created`).toBeVisible();
    passwords[p.key] = ((await shown.textContent()) ?? "").trim(); // the temporary password for now
  }
  await adminPage.goto("/admin/users");
  await expect(adminPage.locator("li.user-row")).toHaveCount(PEOPLE.length + 1);
});

test("each person signs in with the temporary password and chooses their own", async ({ browser }) => {
  for (const p of PEOPLE) {
    const context = await browser.newContext();
    contexts.push(context);
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(emailOf(p));
    await page.getByLabel("Password").fill(pw(p.key));
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/change-password/);
    const own = `${p.key}-Quality-${Math.random().toString(36).slice(2, 8)}-2027`;
    await page.getByLabel(/Temporary password/).fill(pw(p.key));
    await page.getByLabel(/^New password/).fill(own);
    await page.getByLabel(/Repeat the new password/).fill(own);
    await page.getByRole("button", { name: "Save my password" }).click();
    await expect(page).toHaveURL(/\/login/);
    passwords[p.key] = own;
    await page.getByLabel("E-mail").fill(emailOf(p));
    await page.getByLabel("Password").fill(own);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL("/");
    pages.set(p.key, page);
  }
  writeFileSync(PASSWORD_FILE, JSON.stringify(passwords, null, 2), { mode: 0o600 });
  expect(Object.keys(passwords)).toHaveLength(PEOPLE.length);
});

// ------------------------------------------------------------------------------------------------ documents and training

const SOPS = [
  {
    title: "Gowning and entry into the ISO 7 cleanroom", department: "QA",
    sections: {
      purpose: "To lay down the procedure for gowning and entry into the ISO 7 cleanroom used for reel and pouch making, so that people do not bring contamination into the controlled area.",
      scope: "All production, quality and maintenance staff, and all visitors, who enter the reel and pouch cleanroom.",
      responsibility: "Production supervisor: makes sure only trained and gowned people enter.\nQA officer: checks gowning practice every week and records findings.\nEvery person entering: follows this procedure and reports illness before entry.",
      procedure: "7.1.1 Remove jewellery, watches and outer garments in the change room.\n7.1.2 Wash hands for 20 seconds and dry them with a disposable towel.\n7.1.3 Put on the hood, mask, coverall and shoe covers in that order.\n7.1.4 Sanitise gloved hands with 70% isopropyl alcohol before entering through the airlock.\n7.1.5 Record the entry in the cleanroom entry log.",
      annexures: "Annexure 1: Gowning sequence poster. Annexure 2: Cleanroom entry log format.",
    },
    questions: ["TF | Jewellery is removed before gowning. | true | 2", "TF | Shoe covers are put on before the hood. | false | 2", "FILL | Hands are washed for 20 seconds and dried with a ____ towel. | disposable | 2"],
    answers: { tf1: "true", tf2: "false", fill: "disposable" },
  },
  {
    title: "Heat sealing of sterilization pouches", department: "PR",
    sections: {
      purpose: "To define how pouches are heat sealed so that every seal meets the strength and width specification before sterilization.",
      scope: "Heat sealing machines HS-01 and HS-02 in the pouch making area.",
      responsibility: "Operator: sets and records the sealing parameters.\nProduction supervisor: verifies the first piece of each shift.\nQA: reviews the seal strength results before release.",
      procedure: "7.1.1 Check that the heat sealer has a valid calibration label.\n7.1.2 Set the temperature to 170 degrees C and the dwell time to 1.2 seconds.\n7.1.3 Run three pouches and measure the seal strength with the tester; each must be at least 1.5 N per 15 mm.\n7.1.4 Record the parameters and results on the batch record.\n7.1.5 Stop and call the supervisor if any value is outside its limit.",
      annexures: "Annexure 1: Seal strength test method.",
    },
    questions: ["TF | The sealing temperature is set to 170 degrees C. | true | 2", "TF | A seal strength of 1.0 N per 15 mm is acceptable. | false | 2", "FILL | The dwell time is set to 1.2 ____. | seconds | 2"],
    answers: { tf1: "true", tf2: "false", fill: "seconds" },
  },
  {
    title: "Evaluation and approval of suppliers", department: "SCM",
    sections: {
      purpose: "To lay down how suppliers of materials and outsourced services are evaluated, approved and monitored.",
      scope: "All suppliers of packaging material and all outsourced services such as sterilization, testing and calibration.",
      responsibility: "Purchase: registers suppliers and requests approval.\nQA: approves suppliers and signs quality agreements.\nEvaluator: scores each approved supplier every year.",
      procedure: "7.1.1 Classify the supplier as A, B or C according to the risk to product quality.\n7.1.2 For class A suppliers obtain a signed quality agreement before approval.\n7.1.3 QA approves the supplier for each scope of supply.\n7.1.4 Evaluate approved suppliers once a year on quality, timeliness, terms, certification and goodwill.",
      annexures: "Annexure 1: Supplier evaluation form.",
    },
    questions: ["TF | Class A suppliers need a signed quality agreement. | true | 2", "TF | Suppliers are evaluated every five years. | false | 2", "FILL | Suppliers are evaluated once a ____. | year | 2"],
    answers: { tf1: "true", tf2: "false", fill: "year" },
  },
] as const;
const NOT_APPLICABLE = ["definition", "health_safety", "material", "calibrations", "process_map", "reference", "cross_reference"];
const docUrls: string[] = [];
const docNumbers: string[] = [];

async function draft(author: Page, sop: (typeof SOPS)[number]): Promise<string> {
  await author.goto("/documents");
  await submitForm(author, 'input[name="title"]', { typeCode: "SOP", department: sop.department, title: sop.title });
  const url = lastPath(author);
  for (const [key, value] of Object.entries(sop.sections)) await submitForm(author, `input[name="sectionKey"][value="${key}"]`, { value });
  for (const key of NOT_APPLICABLE) await submitForm(author, `input[name="sectionKey"][value="${key}"]`, { notApplicable: true });
  return url;
}

test("Rahul writes three SOPs; Sunita checks and Dr. Joshi approves two; the third waits for approval", async () => {
  for (const [i, sop] of SOPS.entries()) {
    const url = await draft(P("rahul"), sop);
    docUrls.push(url);
    await P("rahul").goto(url);
    docNumbers.push(/RGI-SOP-[A-Z]+-\d+/.exec(await text(P("rahul")))?.[0] as string);
    expect(await submitForm(P("rahul"), 'input[name="action"][value="submit"]', sign("rahul"))).toMatch(/Prepared|review/i);
    await P("sunita").goto(url);
    await submitForm(P("sunita"), 'input[name="action"][value="check"]', sign("sunita"));
    if (i < 2) {
      await P("anil").goto(url);
      await submitForm(P("anil"), 'input[name="action"][value="approve"]', sign("anil"));
    }
  }
  await P("anil").goto(docUrls[0] as string);
  await expect(P("anil").locator(".content")).toContainText(/effective/i);
});

test("a fourth SOP is returned by the checker with a reason and sits in draft with the author", async () => {
  const sop = { ...SOPS[2], title: "Handling of returned sterilization packaging" } as unknown as (typeof SOPS)[number];
  const url = await draft(P("rahul"), sop);
  await submitForm(P("rahul"), 'input[name="action"][value="submit"]', sign("rahul"));
  await P("sunita").goto(url);
  await submitForm(P("sunita"), 'input[name="action"][value="return"]', { reason: "Section 7.1.2 must say who segregates the returned goods and where they are kept." });
  await P("rahul").goto(url);
  await expect(P("rahul").locator(".content")).toContainText("who segregates the returned goods");
});

test("Tara writes the question banks; staff take the tests; Tara verifies some", async () => {
  for (const [i, sop] of SOPS.slice(0, 2).entries()) {
    await P("tara").goto(docUrls[i] as string);
    expect(await submitForm(P("tara"), 'textarea[name="questions"]', { questions: sop.questions.join("\n") })).toContain("Saved 3 assessment questions");
  }
  const take = async (key: string, docIndex: number, good: boolean) => {
    const page = P(key);
    await page.goto("/training");
    await row(page, docNumbers[docIndex] as string).locator('a[href^="/training/"]').click();
    await page.waitForURL(/\/training\/[0-9a-f-]{36}/);
    const names = await page.locator('input[name^="q_"]').evaluateAll((els) => [...new Set(els.map((e) => (e as HTMLInputElement).name))]);
    const a = (SOPS[docIndex] as (typeof SOPS)[number]).answers;
    await page.locator(`input[type="radio"][name="${names[0]}"][value="${good ? a.tf1 : "false"}"]`).check();
    await page.locator(`input[type="radio"][name="${names[1]}"][value="${a.tf2}"]`).check();
    await page.locator(`input[name="${names[2]}"]`).fill(good ? a.fill : "wrong");
    await page.getByLabel(/Password/).fill(pw(key));
    await page.locator('form:has(input[name="assignmentId"]) button[type="submit"]').click();
    await page.waitForLoadState("load");
  };
  for (const key of ["rahul", "sunita", "meera"]) await take(key, 0, true);
  await take("rahul", 1, true);
  await take("vikram", 0, false); // a failed attempt stays in the history
  await P("tara").goto("/training");
  await expect(P("tara").locator(".content")).toContainText("Waiting for my verification");
  for (let i = 0; i < 3; i++) {
    await P("tara").goto("/training");
    const form = P("tara").locator("form").filter({ has: P("tara").locator('input[name="assignmentId"]') }).first();
    if ((await form.count()) === 0) break;
    await submitForm(P("tara"), form, sign("tara"));
  }
});

// ------------------------------------------------------------------------------------------------ quality system

test("the quality policy is published by top management and confirmed by the team", async () => {
  await P("anil").goto("/policy");
  expect(await submitForm(P("anil"), '[name="statement"]', { statement: "Reach Global India designs and makes sterilization packaging and protective products that keep patients and healthcare workers safe. We meet customer and regulatory requirements, control our processes, learn from every complaint and nonconformance, and improve our quality system every year.", ...sign("anil") })).toContain("Published quality policy version");
  for (const key of ["neha", "rahul", "sunita"]) {
    await P(key).goto("/policy");
    await submitForm(P(key), 'input[name="version"]');
  }
});

test("Neha defines the quality objectives; the owners record their results", async () => {
  const objectives = [
    { ref: "QO-2027-01", statement: "Deliver orders on time", metric: "Orders delivered by the promised date", unit: "%", direction: "higher", target: "95", owner: "Rahul Deshmukh", values: ["92", "96"], department: "Production" },
    { ref: "QO-2027-02", statement: "Keep customer complaints low", metric: "Complaints per 100000 units shipped", unit: "per 100000", direction: "lower", target: "5", owner: "Sunita Patil", values: ["3"], department: "Quality" },
    { ref: "QO-2027-03", statement: "Keep suppliers evaluated", metric: "Class A suppliers evaluated in the year", unit: "%", direction: "higher", target: "100", owner: "Vikram Singh", values: ["100"], department: "Purchase" },
  ];
  for (const o of objectives) {
    await P("neha").goto("/objectives");
    await submitForm(P("neha"), '[name="ref"]', { ref: o.ref, statement: o.statement, metric: o.metric, unit: o.unit, direction: o.direction, target: o.target, ownerUserId: o.owner, department: o.department, period: "monthly", startDate: "2027-01-01", endDate: "2027-12-31" });
    const url = lastPath(P("neha"));
    const ownerKey = (PEOPLE.find((p) => p.name === o.owner) as Person).key;
    let month = 1;
    for (const v of o.values) {
      await P(ownerKey).goto(url);
      await submitForm(P(ownerKey), '[name="actual"]', { periodStart: `2027-0${month}-01`, actual: v, comment: `Result for month ${month}` });
      month += 1;
    }
  }
});

test("Neha builds the organisation chart and RACI, Dr. Joshi approves it and appoints the Management Representative", async () => {
  const page = P("neha");
  await page.goto("/organisation");
  const md = "Managing Director", qa = "Head of Quality", pr = "Production Supervisor";
  await submitForm(page, '[name="reportsTo"]', { key: "md", title: md, department: "Management" });
  await page.goto("/organisation");
  const anilBox = await boxFor(page, "holderIds", "Anil Joshi");
  await submitForm(page, '[name="reportsTo"]', { key: "head_quality", title: qa, department: "QA", reportsTo: "md", holderIds: anilBox });
  await page.goto("/organisation");
  const rahulBox = await boxFor(page, "holderIds", "Rahul Deshmukh");
  await submitForm(page, '[name="reportsTo"]', { key: "prod_supervisor", title: pr, department: "PR", reportsTo: "head_quality", holderIds: rahulBox });
  for (const [key, name] of [["document_control", "Document control"], ["change_control", "Change control"]] as const) {
    await page.goto("/organisation");
    await submitForm(page, page.locator("form").filter({ has: page.locator('[name="name"]') }).filter({ hasNot: page.locator('[name="reportsTo"]') }), { key, name });
  }
  await page.goto("/organisation");
  await submitForm(page, '[name="processKey"]', { processKey: "document_control", letter_head_quality: "A", letter_prod_supervisor: "R", letter_md: "I" });
  await P("anil").goto("/organisation");
  expect(await submitForm(P("anil"), P("anil").locator("form").filter({ hasText: "Organisation and responsibilities approved" }), { reason: "Initial approval of the organisation", ...sign("anil") })).toMatch(/Organisation version \d+ approved/);
  await P("anil").goto("/organisation");
  expect(await submitForm(P("anil"), '[name="startDate"]', { userId: "Neha Kulkarni", startDate: "2027-01-01", ...sign("anil") })).toContain("appointed");
});

test("Neha logs communications and corrects one", async () => {
  await P("neha").goto("/communications");
  await submitForm(P("neha"), '[name="summary"]', { occurredOn: "2027-01-12", kind: "meeting", subject: "Monthly operations and quality meeting", summary: "Reviewed January delivery performance (92%), two open nonconformances and the supplier agreement renewal for EtO sterilization.", decisions: "Purchase to renew the EtO agreement by 31 January. QA to close NCR on seal width by 15 February." });
  await P("neha").goto("/communications");
  await P("neha").locator('a[href*="correct="]').first().click();
  await P("neha").waitForLoadState("load");
  await submitForm(P("neha"), '[name="correctionReason"]', { kind: "meeting", summary: "Reviewed January delivery performance (92%), two open nonconformances and the supplier agreement renewal for EtO sterilization. Customer complaint CMP-1 added.", correctionReason: "Minutes omitted the customer complaint discussed." });
});

test("a change to the sealing temperature goes through assessment, approval, actions and closure", async () => {
  await P("rahul").goto("/changes");
  await submitForm(P("rahul"), '[name="riskAssessment"]', { typeCode: "PROCESS", title: "Raise heat sealing temperature on line 2 from 165 to 170 degrees C", description: "Change the sealing temperature set point on heat sealer HS-02 from 165 to 170 degrees C.", reason: "Seal strength was marginal (1.5 N per 15 mm) on the new film lot; a higher temperature gives a larger margin.", impacted: "Heat sealing of pouches\n7.5.6", riskAssessment: "Low. 170 degrees C is inside the validated range of 165 to 175 degrees C; seal strength will be re-verified on three lots.", targetDate: "2027-03-31", resources: "Production engineer for two days; seal strength tester." });
  const url = lastPath(P("rahul"));
  await submitForm(P("rahul"), 'input[name="action"][value="submit"]', sign("rahul"));
  const assessment = { qmsImpact: "Work instruction for heat sealing (SOP) needs the new set point and the validation protocol must be updated.", deviceImpact: "No change to the device specification; seal strength acceptance is unchanged.", authorityNotification: "no" };
  await P("sunita").goto(url);
  await submitForm(P("sunita"), 'input[name="functionKey"][value="qa"]', { ...assessment, ...sign("sunita") });
  await P("meera").goto(url);
  await submitForm(P("meera"), 'input[name="functionKey"][value="production"]', { ...assessment, qmsImpact: "Line 2 operators need to be told of the new set point.", ...sign("meera") });
  await P("anil").goto(url);
  await submitForm(P("anil"), 'input[name="action"][value="approve"]', sign("anil"));
  await P("anil").goto(url);
  await submitForm(P("anil"), '[name="ownerUserId"]', { kind: "other", title: "Update the set-point label on heat sealer HS-02", ownerUserId: "Rahul Deshmukh" });
  await P("rahul").goto(url);
  const ids = await P("rahul").locator('input[name="actionId"]').evaluateAll((els) => [...new Set(els.map((e) => (e as HTMLInputElement).value))]);
  for (const id of ids) {
    await P("rahul").goto(url);
    await submitForm(P("rahul"), `input[name="actionId"][value="${id}"]`, { evidence: "Completed and checked; record attached to the change file.", mode: "complete" });
  }
  await P("anil").goto(url);
  expect(await submitForm(P("anil"), 'input[name="action"][value="close"]', { closureEvidence: "Seal strength measured on three lots at 170 degrees C: 1.9, 2.0 and 2.1 N per 15 mm, all above the 1.5 N limit.", ...sign("anil") })).toContain("Closed.");
  // a second change stays open in assessment
  await P("rahul").goto("/changes");
  await submitForm(P("rahul"), '[name="riskAssessment"]', { typeCode: "PROCESS", title: "Add a second seal strength check at the end of each shift", description: "Add an end-of-shift seal strength check on line 2 in addition to the start-of-shift check.", reason: "To detect drift of the sealing jaw earlier.", impacted: "Heat sealing of pouches\n8.2.6", riskAssessment: "Low. Adds a check; no effect on the product.", targetDate: "2027-04-30", resources: "Five minutes per shift." });
  await submitForm(P("rahul"), 'input[name="action"][value="submit"]', sign("rahul"));
});

// ------------------------------------------------------------------------------------------------ suppliers

test("Vikram registers three suppliers; QA agrees, approves and evaluates them", async () => {
  const suppliers = [
    { name: "Mangal Steri-care Pvt. Ltd.", erp: "V-1001", cls: "A", why: "Sterilizes finished sterile products by ethylene oxide", scope: "eto_sterilization", contact: "Plant manager, +91 20 5550 1001", agreement: "EtO sterilization quality agreement", ref: "QAG-2027-01", full: true },
    { name: "Chemotest Laboratories", erp: "V-1002", cls: "B", why: "Performs microbiological testing on cleanroom and product samples", scope: "micro_testing", contact: "Lab head, +91 22 5550 1002", agreement: "", ref: "", full: false },
    { name: "Universal Calibration Services", erp: "V-1003", cls: "B", why: "Calibrates the measuring instruments", scope: "calibration", contact: "Service manager, +91 20 5550 1003", agreement: "", ref: "", full: false },
  ];
  for (const s of suppliers) {
    await P("vikram").goto("/suppliers");
    await submitForm(P("vikram"), '[name="erpCode"]', { name: s.name, erpCode: s.erp, classCode: s.cls, classRationale: s.why, contact: s.contact });
    const url = lastPath(P("vikram"));
    await submitForm(P("vikram"), '[name="scopeKey"]', { scopeKey: s.scope });
    if (s.agreement) {
      await submitForm(P("vikram"), '[name="reference"]', { title: s.agreement, reference: s.ref, scopeKeys: s.scope });
      await P("anil").goto(url);
      await submitForm(P("anil"), 'input[name="mode"][value="effective"]', { effectiveDate: "2027-01-05", ...sign("anil") });
    }
    await P("anil").goto(url);
    expect(await submitForm(P("anil"), 'input[name="action"][value="approve"]', sign("anil"))).toContain("Approved.");
    if (s.full) {
      await P("sunita").goto(url);
      expect(await submitForm(P("sunita"), '[name="period"]', { period: "FY 2026-27", score_quality: "92", score_timeliness: "85", score_financial_terms: "80", score_certifications: "100", score_goodwill: "90", outcome: "acceptable", comments: "Two late deliveries in the year; all lots passed sterility testing.", ...sign("sunita") })).toContain("Evaluation signed");
    }
  }
});

// ------------------------------------------------------------------------------------------------ equipment, environment, validation

const instruments: { name: string; number: string }[] = [];
test("Meera registers equipment; Sunita calibrates it; one instrument fails and is assessed by QA", async () => {
  const items = [
    { name: "Heat sealer HS-02", kind: "process", location: "Pouch making, line 2", make: "Packwell Machines", model: "PW-400", serial: "PW400-2291", range: "50-250 degrees C", acc: "+/- 2 degrees C", cal: "12" },
    { name: "Seal strength tester ST-01", kind: "measuring", location: "QC laboratory", make: "Testwell Instruments", model: "SST-50", serial: "SST50-7710", range: "0-50 N", acc: "+/- 0.5 N", cal: "12" },
    { name: "Digital micrometer DM-03", kind: "measuring", location: "QC laboratory", make: "Mitoyo", model: "MD-25", serial: "MD25-1184", range: "0-25 mm", acc: "+/- 0.002 mm", cal: "12" },
  ];
  for (const it of items) {
    await P("meera").goto("/equipment");
    await submitForm(P("meera"), '[name="accuracy"]', { name: it.name, kind: it.kind, location: it.location, responsibleUserId: "Sunita Patil", manufacturer: it.make, model: it.model, serial: it.serial, range: it.range, accuracy: it.acc, traceability: "Calibrated against national standards through an accredited laboratory", calibrationMonths: it.cal, calibrationDue: "2027-06-30", maintenanceMonths: "6", maintenanceDue: "2027-03-31" });
    const url = lastPath(P("meera"));
    instruments.push({ name: it.name, number: /RGI-EQ-\d+/.exec(await text(P("meera")))?.[0] as string });
    await P("sunita").goto(url);
    await submitForm(P("sunita"), '[name="certificateRef"]', { performedOn: "2027-01-08", provider: "Universal Calibration Services", certificateRef: `UCS/2027/${instruments.length}01`, asFoundOk: "yes", asLeft: "Within the stated accuracy at all test points", notes: "Calibration certificate filed in the equipment file.", ...sign("sunita") });
    if (it.name.startsWith("Digital micrometer")) {
      await P("sunita").goto(url);
      await submitForm(P("sunita"), '[name="certificateRef"]', { performedOn: "2027-03-10", provider: "Universal Calibration Services", certificateRef: "UCS/2027/309", asFoundOk: "no", asLeft: "Adjusted; now within 0.002 mm", notes: "Found reading 0.012 mm high at 10 mm.", ...sign("sunita") });
      await P("anil").goto(url);
      await submitForm(P("anil"), '[name="conclusion"]', { periodFrom: "2027-01-08", periodTo: "2027-03-10", affected: "Seal width measurements on batches made between January and March", conclusion: "Retained samples of the three batches were re-measured with another micrometer; all seal widths were within specification.", ...sign("anil") });
      await P("meera").goto(url);
      await submitForm(P("meera"), 'input[name="action"][value="return"]', sign("meera"));
    }
  }
  await P("meera").goto(`/equipment`);
  expect(await text(P("meera"))).toContain("Heat sealer HS-02");
});

test("Meera records cleanroom readings and an excursion; Dr. Joshi dispositions it; an entry is refused", async () => {
  const reading = async (parameterKey: string, value: string, takenAt: string, sourceRef = "") => {
    await P("meera").goto("/environment");
    return submitForm(P("meera"), '[name="takenAt"]', { parameterKey, value, takenAt, ...(sourceRef ? { sourceRef } : {}) });
  };
  await reading("cr1_temp", "21", "2027-02-01T09:00", "Data logger DL-04");
  await reading("cr1_rh", "48", "2027-02-01T09:00", "Data logger DL-04");
  await reading("cr1_temp", "22", "2027-02-02T09:00");
  await reading("cr1_dp", "13", "2027-02-02T09:00");
  await reading("cr1_dp", "8", "2027-02-03T09:00", "Magnehelic gauge, door seal worn");
  const excursion = lastPath(P("meera"));
  await P("anil").goto(excursion);
  await submitForm(P("anil"), '[name="impact"]', { impact: "Pouch making stopped for two hours while the door seal was replaced; no product was exposed.", affectedBatches: "None; line was idle", actions: "Door seal replaced and differential pressure restored to 14 Pa; weekly seal check added to the maintenance plan.", ncrRef: "RGI-NCR-0001", ...sign("anil") });
  await P("meera").goto("/environment");
  await submitForm(P("meera"), '[name="person"]', { person: "Visitor from a customer audit", "q:Gowned per gowning SOP": "yes", "q:No illness or open wounds": "no", "q:No jewellery or cosmetics": "yes" });
});

test("Meera validates the sealing process and a software package; Dr. Joshi approves the process validation", async () => {
  const stages = ["iq", "oq", "pq"];
  await P("meera").goto("/validation");
  await submitForm(P("meera"), '[name="softwareVersion"]', { kind: "special_process", name: "Heat sealing of sterilization pouches, line 2", description: "Continuous heat sealing of paper and film pouches (ISO 11607-2).", ownerUserId: "Meera Iyer", equipment: "Heat sealer HS-02", parameters: "Seal temperature | 165-175 degrees C\nDwell time | 1.0-1.5 s", intervalMonths: "12", softwareVersion: "", supplier: "" }).catch(() => "");
  const url = lastPath(P("meera"));
  expect(url).toMatch(/\/validation\/[0-9a-f-]{36}/);
  for (const stage of stages) {
    await P("meera").goto(url);
    await submitForm(P("meera"), '[name="protocolRef"]', { stage, protocolRef: `VP-SEAL-${stage.toUpperCase()}-01`, reportRef: `VR-SEAL-${stage.toUpperCase()}-01`, performedOn: "2027-01-20", passed: "yes", summary: `${stage.toUpperCase()} completed: all acceptance criteria met on three consecutive runs.`, ...sign("meera") });
  }
  await P("anil").goto(url);
  expect(await submitForm(P("anil"), 'input[name="action"][value="approve"]', sign("anil"))).toContain("Validation approved");
  await P("meera").goto("/validation");
  await submitForm(P("meera"), '[name="softwareVersion"]', { kind: "software", name: "Label printing software", description: "Prints lot number, manufacturing and expiry dates on pouch labels.", ownerUserId: "Meera Iyer", equipment: "", parameters: "", intervalMonths: "24", softwareVersion: "5.2", supplier: "Printmark Systems", intendedUse: "production", riskClass: "high" });
});

// ------------------------------------------------------------------------------------------------ production

let batchUrl = "";
let lot = "";
test("Rahul runs a batch; Dr. Joshi resolves the deviation and releases it; Rahul ships it", async () => {
  const equipment = (instruments[0] as { number: string }).number;
  const tester = (instruments[1] as { number: string }).number;
  await P("rahul").goto("/production");
  const opened = await submitForm(P("rahul"), '[name="plannedQuantity"]', { productCode: "POUCH-100X200", plannedQuantity: "5000", unit: "pcs" });
  batchUrl = lastPath(P("rahul"));
  lot = /RGI-LOT-\d+/.exec(opened)?.[0] as string;
  const step = (key: string, values: Record<string, string>) => submitForm(P("rahul"), `input[name="stepKey"][value="${key}"]`, { ...values, ...sign("rahul") });
  await step("sealing", { "v:Seal temperature": "178", "v:Dwell time": "1.2", equipment, notes: "Temperature overshoot noted on the controller display." });
  await P("rahul").goto(batchUrl);
  await step("seal_strength", { "v:Seal strength": "2.0", equipment: tester });
  await submitForm(P("rahul"), '[name="materialLot"]', { materialLot: "FILM-2027-018", item: "Medical grade paper / film laminate, 100 mm reel", quantity: "120", unit: "kg" });
  await submitForm(P("rahul"), 'input[name="action"][value="complete"]', { producedQuantity: "4900", rejectedQuantity: "100" });
  await P("anil").goto(batchUrl);
  await submitForm(P("anil"), '[name="deviationId"]', { decision: "Retained samples tested for seal strength and peel: all pass; temperature overshoot caused by controller drift, corrected.", ncrRef: "RGI-NCR-0002" });
  expect(await submitForm(P("anil"), 'input[name="action"][value="release"]', sign("anil"))).toContain("Batch released");
  await P("rahul").goto(batchUrl);
  await submitForm(P("rahul"), '[name="customer"]', { customer: "City Hospital, Pune", quantity: "3000", shippedOn: "2027-02-10", documentRef: "INV-2027-0142" });
  await P("rahul").goto(batchUrl);
  await submitForm(P("rahul"), '[name="customer"]', { customer: "Sahyadri Surgical Centre, Nashik", quantity: "1500", shippedOn: "2027-02-12", documentRef: "INV-2027-0151" });
  // a second batch is left in progress
  await P("rahul").goto("/production");
  await submitForm(P("rahul"), '[name="plannedQuantity"]', { productCode: "POUCH-100X200", plannedQuantity: "8000", unit: "pcs" });
});

// ------------------------------------------------------------------------------------------------ quality events, complaints, audits

test("a nonconformance on the shipped lot is held, investigated, corrected and followed by a CAPA", async () => {
  await P("rahul").goto("/quality");
  await submitForm(P("rahul"), '[name="severityCode"]', { description: "Seal width measured at 7.2 mm on retained samples against a specification of 8 mm minimum.", stage: "post_delivery", product: "Sterilization pouch 100 x 200 mm", lotRef: lot, quantity: "300 pcs", department: "Production", severityCode: "MAJOR" });
  const nc = lastPath(P("rahul"));
  await P("sunita").goto(nc);
  await submitForm(P("sunita"), 'input[name="action"][value="evaluate"]', { investigationNeeded: "yes", investigationNote: "Seal jaw wear suspected on heat sealer HS-02.", customerNotification: "Customers who received the lot will be informed by advisory notice.", fieldAction: "Advisory notice to customers; quarantine of unused stock.", ...sign("sunita") });
  await P("sunita").goto(nc);
  await submitForm(P("sunita"), 'input[name="action"][value="disposition"]', { disposition: "rework", regulatoryConfirmed: "no", reworkProcedure: "RGI-SOP-PR-001", ...sign("sunita") });
  await P("sunita").goto(nc);
  await submitForm(P("sunita"), '[name="problem"]', { kind: "corrective", ownerUserId: "Rahul Deshmukh", problem: "Seal width below specification on pouches from heat sealer HS-02, traced to seal jaw wear." });
  const capa = lastPath(P("sunita"));
  await P("rahul").goto(capa);
  await submitForm(P("rahul"), '[name="rootCause"]', { method: "5_why", rootCause: "The sealing jaw wore beyond its limit because wear was not measured in the preventive maintenance plan." });
  await P("rahul").goto(capa);
  await submitForm(P("rahul"), '[name="dueDate"]', { description: "Replace the sealing jaw and add a monthly jaw wear measurement to the maintenance plan", ownerUserId: "Meera Iyer", dueDate: "2027-03-15" });
  await P("rahul").goto(capa);
  await submitForm(P("rahul"), 'input[name="action"][value="submit_plan"]', {});
  await P("sunita").goto(capa);
  await submitForm(P("sunita"), 'input[name="action"][value="approve_plan"]', sign("sunita"));
});

test("Vikram logs a complaint; Sunita investigates; Dr. Joshi decides it is reportable and submits the report", async () => {
  await P("vikram").goto("/complaints");
  const logged = await submitForm(P("vikram"), '[name="awareOn"]', { channel: "email", customer: "City Hospital, Pune", product: "Sterilization pouch 100 x 200 mm", lotRef: lot, description: "The central sterile supply department found seals opening on 12 pouches during steam sterilization.", occurredOn: "2027-02-14", awareOn: "2027-02-15" });
  const url = lastPath(P("vikram"));
  expect(logged + (await text(P("vikram")))).toMatch(/RGI-CMP-\d+/);
  await P("sunita").goto(url);
  await submitForm(P("sunita"), 'input[name="action"][value="investigate"]', { investigated: "yes", rcaMethod: "5_why", rootCause: "Seal jaw wear on heat sealer HS-02 reduced seal width on part of the batch.", ...sign("sunita") });
  await P("anil").goto(url);
  await submitForm(P("anil"), '[name="rationale"]', { q_harm: "yes", q_recurrence: "yes", reportable: "yes", reportTypes: "demo_serious", rationale: "Opening seals could allow non-sterile instruments to be used; a recall and a report to the authority are required.", ...sign("anil") });
  await P("anil").goto(url);
  const report = (await P("anil").locator('a[href^="/complaints/reports/"]').first().getAttribute("href")) as string;
  await P("anil").goto(report);
  await submitForm(P("anil"), 'input[name="action"][value="submit"]', { submittedOn: "2027-02-20", authorityRef: "CDSCO/MDR/2027/0412", proof: "Portal submission receipt saved in the complaint file", ...sign("anil") });
  await P("sunita").goto(url);
  await submitForm(P("sunita"), '[name="respondedOn"]', { respondedOn: "2027-02-22", summary: "Replacement pouches from a different lot were sent; the customer was told of the cause and the recall." });
});

test("Sunita raises a recall for the lot with the customers filled from traceability; Dr. Joshi approves and issues it", async () => {
  await P("sunita").goto("/notices");
  await submitForm(P("sunita"), '[name="customerAction"]', { kind: "recall", products: "Sterilization pouch 100 x 200 mm", lots: lot, reason: "Seal width below specification on part of the lot; seals may open during sterilization.", customerAction: "Stop using pouches from this lot, quarantine remaining stock and return it to Reach Global India." });
  const url = lastPath(P("sunita"));
  expect(await submitForm(P("sunita"), 'button:has-text("Fill from traceability")')).toContain("customer(s) added from traceability");
  await P("anil").goto(url);
  await submitForm(P("anil"), 'input[name="action"][value="approve"]', sign("anil"));
});

test("Dr. Joshi plans an internal audit; Meera performs it, finds a minor nonconformity and reports", async () => {
  await P("anil").goto("/quality/audits");
  const auditee = await boxFor(P("anil"), "auditeeIds", "Rahul Deshmukh");
  await submitForm(P("anil"), '[name="scope"]', { title: "Document control and training records", kind: "planned", plannedDate: "2027-03-02", scope: "Control of SOPs in production and QA, training records of production staff", clauses: "4.2.4, 6.2", auditorUserId: "Meera Iyer", auditeeDepartment: "Production", auditeeIds: auditee });
  const audit = lastPath(P("anil"));
  await P("meera").goto(audit);
  await submitForm(P("meera"), 'input[name="action"][value="start"]', sign("meera"));
  await P("meera").goto(audit);
  await submitForm(P("meera"), '[name="question"]', { question: "Are only effective SOP revisions available at the heat sealing line?", reference: "4.2.4" });
  await P("meera").goto(audit);
  const item = await P("meera").locator('input[name="itemId"]').first().getAttribute("value");
  await submitForm(P("meera"), `input[name="itemId"][value="${item}"]`, { result: "minor_nc", evidence: "A printed copy of revision 00 of the heat sealing SOP was found at line 2 after revision 01 became effective." });
  await P("meera").goto(audit);
  await submitForm(P("meera"), '[name="grade"]', { grade: "minor_nc", description: "Superseded printed copy of the heat sealing SOP found at line 2.", reference: "4.2.4" });
  await P("meera").goto(audit);
  expect(await submitForm(P("meera"), 'input[name="action"][value="report"]', { summary: "The system for document control is working; one superseded printed copy was found at line 2 and has been removed. A corrective action was raised.", ...sign("meera") })).toContain("Audit report issued");
});

// ------------------------------------------------------------------------------------------------ design and management review

test("Rahul runs a design project; Sunita reviews; Dr. Joshi approves; the project is completed", async () => {
  await P("rahul").goto("/design");
  await submitForm(P("rahul"), '[name="intendedUse"]', { name: "Self-sealing sterilization pouch 150 x 300 mm", intendedUse: "Sterile barrier for steam sterilization of surgical instrument sets in hospitals", managerUserId: "Rahul Deshmukh", stages: "Concept and requirements\nDesign freeze *\nValidation and transfer *", responsibilities: "Rahul Deshmukh leads; Sunita Patil reviews and verifies; Dr. Joshi approves.", resources: "Pouch line 2, QC laboratory, two engineers for eight weeks", riskFileRef: "RMF-POUCH-150X300" });
  const url = lastPath(P("rahul"));
  await submitForm(P("rahul"), '[name="requirement"]', { ref: "IN-1", kind: "standard", requirement: "Seal strength of at least 1.5 N per 15 mm after sterilization, tested according to ISO 11607-1", source: "ISO 11607-1" });
  await submitForm(P("rahul"), '[name="requirement"]', { ref: "IN-2", kind: "functional", requirement: "The pouch must hold an instrument set of up to 1.5 kg without tearing", source: "Customer brief CB-2027-03" });
  for (let i = 0; i < 2; i++) {
    await P("anil").goto(url);
    await submitForm(P("anil"), 'input[name="kind"][value="input"]', sign("anil"));
  }
  await P("rahul").goto(url);
  const inputs = await P("rahul").locator('input[name="covers"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await submitForm(P("rahul"), '[name="acceptanceCriteria"]', { ref: "OUT-1", description: "Pouch material, size and seal specification", documentRef: "RGI-SPEC-POUCH-150X300", acceptanceCriteria: "Seal strength at least 1.5 N per 15 mm; seal width at least 8 mm", covers: inputs[0] as string });
  await P("rahul").goto(url);
  await submitForm(P("rahul"), '[name="acceptanceCriteria"]', { ref: "OUT-2", description: "Load test method and result", documentRef: "RGI-TM-LOAD-01", acceptanceCriteria: "No tear with 1.5 kg for 30 minutes", covers: inputs[1] as string });
  for (let i = 0; i < 2; i++) {
    await P("anil").goto(url);
    await submitForm(P("anil"), 'input[name="kind"][value="output"]', sign("anil"));
  }
  await P("anil").goto(url);
  await submitForm(P("anil"), 'input[name="action"][value="approve_plan"]', sign("anil"));
  await P("sunita").goto(url);
  const participant = await boxFor(P("sunita"), "participants", "Rahul Deshmukh");
  for (const stage of ["Design freeze", "Validation and transfer"]) {
    await P("sunita").goto(url);
    await submitForm(P("sunita"), 'input[name="kind"][value="review"]', { stage, decision: "proceed", participants: participant, findings: `${stage}: requirements, outputs and risk file reviewed; no open issues.`, ...sign("sunita") });
  }
  for (const [i, input] of inputs.entries()) {
    await P("sunita").goto(url);
    await submitForm(P("sunita"), 'input[name="kind"][value="verification"]', { inputId: input, method: i === 0 ? "Peel test on 30 pouches from three lots after sterilization" : "Load test with a 1.5 kg instrument set for 30 minutes", criteria: i === 0 ? "At least 1.5 N per 15 mm" : "No tear or seal opening", sampleRationale: i === 0 ? "n=30 from three lots gives a 95% confidence of at least 90% conformity" : "n=10 pouches; destructive test with tight tolerance", protocolRef: `VP-DES-0${i + 1}`, reportRef: `VR-DES-0${i + 1}`, performedOn: "2027-02-25", passed: "yes", summary: "All samples met the acceptance criterion.", ...sign("sunita") });
  }
  await P("sunita").goto(url);
  await submitForm(P("sunita"), 'input[name="kind"][value="validation"]', { representativeProduct: "First production lot of the 150 x 300 mm pouch", rationale: "Largest size, so the worst case for load and seal length", evaluationRef: "PE-POUCH-150X300", reportRef: "VAL-DES-01", performedOn: "2027-03-01", passed: "yes", summary: "Hospital in-use trial on 50 pouches: sterility maintained and no seal failures.", ...sign("sunita") });
  await P("rahul").goto(url);
  await submitForm(P("rahul"), 'input[name="kind"][value="transfer"]', { item: "Work instruction and line trial for the 150 x 300 mm pouch", passed: "yes", notes: "Work instruction issued; production trial of 500 pouches met the specification.", ...sign("rahul") });
  await P("anil").goto(url);
  expect(await submitForm(P("anil"), 'input[name="action"][value="complete"]', sign("anil"))).toContain("Design project completed");
  // a second project stays in planning
  await P("rahul").goto("/design");
  await submitForm(P("rahul"), '[name="intendedUse"]', { name: "Dental consumable pouch for hand pieces", intendedUse: "Single-use sterile packaging for dental hand pieces", managerUserId: "Rahul Deshmukh", stages: "Concept\nDesign freeze *", responsibilities: "Rahul Deshmukh leads", resources: "Pouch line 1", riskFileRef: "" });
});

test("Neha plans the annual management review, compiles the inputs from every module and adds her notes", async () => {
  await P("neha").goto("/reviews");
  await submitForm(P("neha"), '[name="periodFrom"]', { title: "Management review for the first quarter of 2027", plannedDate: "2027-04-15", periodFrom: "2027-01-01", periodTo: "2027-03-31", chairUserId: "Dr. Anil Joshi" });
  const url = lastPath(P("neha"));
  expect(await submitForm(P("neha"), 'button:has-text("Compile from all modules")')).toContain("compiled");
  await P("neha").goto(url);
  const missing = /Without data or a note: ([a-l](?:, [a-l])*)/.exec(await text(P("neha")))?.[1]?.split(", ") ?? [];
  for (const clause of missing) {
    await P("neha").goto(url);
    await submitForm(P("neha"), P("neha").locator("form").filter({ has: P("neha").locator(`input[name="clause"][value="${clause}"]`) }).filter({ has: P("neha").locator('[name="notes"]') }), { notes: "Reviewed: nothing to report for this quarter." });
  }
  await P("neha").goto(url);
  expect(await submitForm(P("neha"), '[name="decision"]', { clause: "d", decision: "Recruit a second QC inspector to cover calibration and seal strength checks by 30 June 2027" })).toContain("Decision recorded");
  await P("anil").goto(url);
  expect(await submitForm(P("anil"), 'input[name="action"][value="hold"]', { minutes: "All twelve inputs were reviewed. The quality system is suitable and effective. Decisions: recruit a second QC inspector; renew the EtO sterilization agreement; replace sealing jaws on all heat sealers.", ...sign("anil") })).toContain("Minutes approved");
});

test("Meera does the periodic review of an effective document and an external standard is registered", async () => {
  await P("meera").goto(docUrls[0] as string);
  await submitForm(P("meera"), 'select[name="outcome"]', { outcome: "no_change", ...sign("meera") });
  await P("neha").goto("/documents/external");
  await submitForm(P("neha"), '[name="identifier"]', { identifier: "ISO 11607-1", title: "Packaging for terminally sterilized medical devices, part 1", edition: "2019", source: "ISO", ownerUserId: "Neha Kulkarni", distribution: "QA, Production", checkIntervalMonths: "12", lastChecked: "2027-01-15" });
});

test("every role can now open its screens and finds data in each module", async () => {
  const checks: [string, string, string][] = [
    ["neha", "/documents", "Gowning and entry into the ISO 7 cleanroom"], ["neha", "/changes", "Raise heat sealing temperature"], ["rahul", "/quality", "RGI-NCR-"],
    ["sunita", "/complaints", "City Hospital"], ["sunita", "/notices", "Sterilization pouch 100 x 200 mm"], ["vikram", "/suppliers", "Mangal Steri-care"],
    ["meera", "/equipment", "Heat sealer HS-02"], ["meera", "/environment", "Cleanroom 1"], ["meera", "/validation", "Heat sealing of sterilization pouches, line 2"],
    ["rahul", "/production", "RGI-LOT-"], ["anil", "/design", "Self-sealing sterilization pouch"], ["neha", "/objectives", "QO-2027-01"],
    ["anil", "/policy", "Reach Global India designs"], ["neha", "/organisation", "Head of Quality"], ["neha", "/communications", "Monthly operations and quality meeting"],
    ["neha", "/reviews", "Management review for the first quarter of 2027"], ["anil", "/quality/audits?year=2027", "Document control and training records"], ["tara", "/training", "Training"],
  ];
  for (const [key, path, expected] of checks) {
    await P(key).goto(path);
    expect(await text(P(key)), `${person(key).name} on ${path}`).toContain(expected);
  }
  
});
