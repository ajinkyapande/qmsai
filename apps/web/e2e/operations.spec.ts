import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/** Work environment (EQP) and validation (VAL). */
test.describe.configure({ mode: "serial" });

let monitor: Page, qa: Page;

test.beforeAll(async ({ browser }) => {
  monitor = (await session(browser, "reviewer")).page;
  qa = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [monitor, qa]) await p.context().close();
});

test.describe("work environment", () => {
  test("a reading within limits is recorded; one beyond the action limit opens an excursion", async () => {
    await monitor.goto("/environment");
    await expect(monitor.locator(".content")).toContainText("Cleanroom 1");
    expect(await submitForm(monitor, '[name="takenAt"]', { parameterKey: "cr1_temp", value: "21", takenAt: "2026-12-01T09:00" })).toContain("within limits");
    await monitor.goto("/environment");
    const banner = await submitForm(monitor, '[name="takenAt"]', { parameterKey: "cr1_dp", value: "8", takenAt: "2026-12-01T10:00" });
    expect(new URL(monitor.url()).pathname).toMatch(/^\/environment\/excursions\/[0-9a-f-]{36}$/);
    expect(banner).toContain("Action limit exceeded");
  });

  test("an action-limit excursion requires an NCR number in the form; QA then signs the disposition", async () => {
    const path = new URL(monitor.url()).pathname;
    await qa.goto(path);
    await expect(qa.locator('[name="ncrRef"]')).toHaveAttribute("required", "");
    expect(await submitForm(qa, '[name="impact"]', { impact: "Line idle", affectedBatches: "None", actions: "Door seal fixed", ncrRef: "RGI-NCR-099" }, "approver")).toContain("Disposition signed");
  });

  test("a person is refused entry when a checklist answer is no, and the refusal is recorded", async () => {
    await monitor.goto("/environment");
    const banner = await submitForm(monitor, '[name="person"]', { person: "Visitor (e2e)", "q:Gowned per gowning SOP": "yes", "q:No illness or open wounds": "no", "q:No jewellery or cosmetics": "yes" });
    expect(banner).toContain("Entry refused");
  });

  test("the trend shows the excursion reading", async () => {
    await monitor.goto("/environment/trend?parameter=cr1_dp&from=2026-12-01&to=2026-12-01");
    await expect(monitor.locator(".content")).toContainText(/[1-9]\d* beyond a limit/);
  });
});

test.describe("validation", () => {
  let item = "";
  test("validation registers software with its version, intended use and risk class", async () => {
    await monitor.goto("/validation");
    const banner = await submitForm(monitor, '[name="softwareVersion"]', { kind: "software", name: `Label printing software ${unique()}`, description: "Prints lot and expiry on labels", ownerUserId: "Ravi Reviewer", intervalMonths: "24", softwareVersion: "5.0", intendedUse: "production", riskClass: "high" });
    item = new URL(monitor.url()).pathname;
    expect(item).toMatch(/^\/validation\/[0-9a-f-]{36}$/);
    expect(banner + (await monitor.locator(".content").innerText())).toMatch(/RGI-VP-\d+/);
  });

  test("QA cannot approve before the required stages have passed", async () => {
    await qa.goto(item);
    expect(await submitForm(qa, 'input[name="action"][value="approve"]', {}, "approver")).toContain("stages without a passing record");
  });

  test("the risk assessment and software test are recorded with signatures; then QA approves", async () => {
    for (const stage of ["risk_assessment", "software_test"]) {
      await monitor.goto(item);
      expect(await submitForm(monitor, '[name="protocolRef"]', { stage, protocolRef: `VP-${stage}`, reportRef: `VR-${stage}`, performedOn: "2026-12-01", passed: "yes", summary: "Pass" }, "reviewer")).toContain("Stage recorded");
    }
    await qa.goto(item);
    expect(await submitForm(qa, 'input[name="action"][value="approve"]', {}, "approver")).toContain("Validation approved");
  });

  test("a new software version requires revalidation", async () => {
    await monitor.goto(item);
    expect(await submitForm(monitor, 'input[name="action"][value="version"]', { version: "5.1", reason: "Vendor patch" })).toContain("Version recorded");
    await expect(monitor.locator(".content")).toContainText("Revalidation required");
  });
});
