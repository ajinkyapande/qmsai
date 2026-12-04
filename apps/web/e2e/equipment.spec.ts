import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/** Equipment (EQP): register, calibrate, fail a calibration, assess the impact, return to service. */
test.describe.configure({ mode: "serial" });

let engineer: Page, metrology: Page, qa: Page, equipmentUrl = "";
const name = `E2E tester ${unique()}`;

test.beforeAll(async ({ browser }) => {
  engineer = (await session(browser, "reviewer")).page;
  metrology = (await session(browser, "checker")).page;
  qa = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [engineer, metrology, qa]) await p.context().close();
});

const calibrate = (asFoundOk: "yes" | "no", cert: string) =>
  submitForm(metrology, '[name="certificateRef"]', { performedOn: "2026-12-01", provider: "Universal Calibration", certificateRef: cert, asFoundOk, asLeft: "Within +/-0.3 N" }, "checker");

test("engineering registers a measuring instrument and gets an RGI-EQ number", async () => {
  await engineer.goto("/equipment");
  await submitForm(engineer, '[name="accuracy"]', { name, kind: "measuring", location: "QC lab", responsibleUserId: "Chetan Checker", range: "0-50 N", accuracy: "+/-0.5 N", calibrationMonths: "12", calibrationDue: "2027-01-31" });
  equipmentUrl = new URL(engineer.url()).pathname;
  expect(equipmentUrl).toMatch(/^\/equipment\/[0-9a-f-]{36}$/);
  await expect(engineer.locator(".content")).toContainText(/RGI-EQ-\d+/);
  await engineer.goto("/equipment");
  await expect(engineer.locator(".content")).toContainText(name);
});

test("metrology signs a calibration: the next due date is set", async () => {
  await metrology.goto(equipmentUrl);
  const banner = await calibrate("yes", `UC/${unique()}/1`);
  expect(banner).toContain("Next due 2027-12-01");
});

test("a calibration that finds the instrument out of tolerance takes it out of service", async () => {
  await metrology.goto(equipmentUrl);
  const banner = await calibrate("no", `UC/${unique()}/2`);
  expect(banner).toContain("out of service");
});

test("returning to service is blocked until QA has signed an impact assessment", async () => {
  await engineer.goto(equipmentUrl);
  const refused = await submitForm(engineer, 'input[name="action"][value="return"]', {}, "reviewer");
  expect(refused).toContain("impact assessment");
});

test("QA signs the impact assessment, then engineering returns the instrument to service", async () => {
  await qa.goto(equipmentUrl);
  const signed = await submitForm(qa, '[name="conclusion"]', { periodFrom: "2026-01-01", periodTo: "2026-12-01", affected: "Lots tested since the last calibration", conclusion: "Retained samples retested: all pass" }, "approver");
  expect(signed).not.toMatch(/required|refused/i);
  await engineer.goto(equipmentUrl);
  const back = await submitForm(engineer, 'input[name="action"][value="return"]', {}, "reviewer");
  expect(back).toContain("Returned to service");
});
