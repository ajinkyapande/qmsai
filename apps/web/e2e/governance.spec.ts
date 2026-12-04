import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/** Management (MGT): policy, objectives, organisation and RACI, Management Representative, communication log, review. */
test.describe.configure({ mode: "serial" });

let author: Page, approver: Page, controller: Page, admin: Page;

test.beforeAll(async ({ browser }) => {
  author = (await session(browser, "author")).page;
  approver = (await session(browser, "approver")).page;
  controller = (await session(browser, "controller")).page;
  admin = (await session(browser, "admin")).page;
});
test.afterAll(async () => {
  for (const p of [author, approver, controller, admin]) await p.context().close();
});

test.describe("quality policy", () => {
  test("publishing the policy needs a valid signature", async () => {
    await approver.goto("/policy");
    expect(await submitForm(approver, '[name="statement"]', { statement: "A policy that will not be published", password: "wrong-password" })).toContain("password was not accepted");
  });

  test("top management publishes the policy with a signature, and the author is asked to confirm it", async () => {
    await approver.goto("/policy");
    expect(await submitForm(approver, '[name="statement"]', { statement: "We deliver safe, effective sterilization packaging (e2e)." }, "approver")).toContain("Published quality policy version");
    await author.goto("/");
    await expect(author.locator(".content")).toContainText("A new quality policy has been published");
  });

  test("the author confirms read and understood, and the confirmation list shows them", async () => {
    await author.goto("/policy");
    expect(await submitForm(author, 'input[name="version"]')).toContain("confirmation is recorded");
    await approver.goto("/policy");
    await expect(approver.locator(".content")).toContainText("Asha Author (");
  });
});

test.describe("quality objectives", () => {
  let objective = "";
  test("the Management Representative defines an objective with an owner and a target", async () => {
    await controller.goto("/objectives");
    const banner = await submitForm(controller, '[name="ref"]', { ref: `QO-E2E-${unique()}`, statement: "On-time delivery (e2e)", metric: "Orders delivered on time", unit: "%", direction: "higher", target: "95", ownerUserId: "Asha Author", period: "monthly", startDate: "2027-01-01", endDate: "2027-12-31" });
    objective = new URL(controller.url()).pathname;
    expect(objective).toMatch(/^\/objectives\/[0-9a-f-]{36}$/);
    expect(banner).toContain("defined");
  });

  test("the owner records a value below target (red); changing it needs a reason; the corrected value is green", async () => {
    await author.goto(objective);
    expect(await submitForm(author, '[name="actual"]', { periodStart: "2027-01-01", actual: "90" })).toContain("Value recorded: red");
    await author.goto(objective);
    expect(await submitForm(author, '[name="actual"]', { periodStart: "2027-01-01", actual: "96" })).toContain("give a reason");
    await author.goto(objective);
    expect(await submitForm(author, '[name="actual"]', { periodStart: "2027-01-01", actual: "96", reason: "Late entry corrected" })).toContain("Value recorded: green");
  });
});

test.describe("organisation, RACI and the Management Representative", () => {
  test("HR/Admin builds the org chart: positions, a process and the RACI letters", async () => {
    await admin.goto("/organisation");
    await expect(admin.getByText("Add or change a position")).toBeVisible();
    const holder = await admin.locator('label:has-text("Aarti Approver") input[name="holderIds"]').getAttribute("value");
    expect(await submitForm(admin, '[name="reportsTo"]', { key: "md", title: "Managing Director" })).toContain("saved");
    await admin.goto("/organisation");
    expect(await submitForm(admin, '[name="reportsTo"]', { key: "qa_head", title: "Head QA/QC", department: "QA", reportsTo: "md", holderIds: holder as string, roleKeys: "qa_head" })).toContain("saved");
    await admin.goto("/organisation");
    const processForm = admin.locator("form").filter({ has: admin.locator('[name="name"]') }).filter({ hasNot: admin.locator('[name="reportsTo"]') });
    expect(await submitForm(admin, processForm, { key: "change_control", name: "Change control" })).toContain("saved");
    await admin.goto("/organisation");
    expect(await submitForm(admin, '[name="processKey"]', { processKey: "change_control", letter_qa_head: "A", letter_md: "I" })).toContain("RACI saved");
    await expect(admin.locator(".content")).toContainText("Head QA/QC");
  });

  test("approval of the organisation needs a valid signature; then the QA Head approves it", async () => {
    await approver.goto("/organisation");
    const form = approver.locator("form").filter({ hasText: "Organisation and responsibilities approved" });
    expect(await submitForm(approver, form, { reason: "e2e", password: "wrong-password" })).toContain("password was not accepted");
    await approver.goto("/organisation");
    expect(await submitForm(approver, approver.locator("form").filter({ hasText: "Organisation and responsibilities approved" }), { reason: "Initial approval" }, "approver")).toMatch(/Organisation version \d+ approved/);
  });

  test("top management appoints the Management Representative with a signature", async () => {
    await approver.goto("/organisation");
    expect(await submitForm(approver, '[name="startDate"]', { userId: "Aarti Approver", startDate: "2026-01-01" }, "approver")).toContain("appointed");
  });
});

test.describe("internal communication", () => {
  test("the keeper records an entry, and corrects it with a new entry and a reason", async () => {
    await controller.goto("/communications");
    expect(await submitForm(controller, '[name="summary"]', { occurredOn: "2027-01-10", kind: "meeting", subject: `Monthly OLT ${unique()}`, summary: "Objectives reviewed." })).toContain("Entry recorded");
    await controller.goto("/communications");
    await controller.locator('a[href*="correct="]').first().click();
    await controller.waitForLoadState("load");
    expect(await submitForm(controller, '[name="correctionReason"]', { kind: "meeting", summary: "Objectives reviewed; QO-02 off target.", correctionReason: "Minutes incomplete" })).toContain("Correction recorded");
  });
});

test.describe("management review", () => {
  let review = "";
  test("the Management Representative plans a review and compiles the pack from all modules", async () => {
    await controller.goto("/reviews");
    await submitForm(controller, '[name="periodFrom"]', { title: `Annual MRM ${unique()}`, plannedDate: "2026-12-20", periodFrom: "2026-01-01", periodTo: "2026-12-31", chairUserId: "Aarti Approver" });
    review = new URL(controller.url()).pathname;
    expect(review).toMatch(/^\/reviews\/[0-9a-f-]{36}$/);
    expect(await submitForm(controller, 'button:has-text("Compile from all modules")')).toContain("compiled");
    const text = (await controller.locator(".content").innerText()).replace(/\s+/g, " ");
    for (const input of ["Complaints:", "Internal audits:", "CAPA:"]) expect(text).toContain(input);
  });

  test("minutes are refused while inputs have neither data nor a note; notes and a decision fix that; the chair approves", async () => {
    test.setTimeout(240_000);
    await approver.goto(review);
    expect(await submitForm(approver, 'input[name="action"][value="hold"]', { minutes: "x" }, "approver")).toContain("Inputs without data or a note");
    await controller.goto(review);
    const missing = /Without data or a note: ([a-l](?:, [a-l])*)/.exec((await controller.locator(".content").innerText()).replace(/\s+/g, " "))?.[1]?.split(", ").filter(Boolean) ?? [];
    for (const clause of missing) {
      await controller.goto(review);
      await submitForm(controller, controller.locator("form").filter({ has: controller.locator(`input[name="clause"][value="${clause}"]`) }).filter({ has: controller.locator('[name="notes"]') }), { notes: "Reviewed: nothing to report" });
    }
    await controller.goto(review);
    expect(await submitForm(controller, '[name="decision"]', { clause: "d", decision: "Add a second QC inspector" })).toContain("Decision recorded");
    await approver.goto(review);
    expect(await submitForm(approver, 'input[name="action"][value="hold"]', { minutes: "All inputs reviewed; one resource decision." }, "approver")).toContain("Minutes approved");
  });

  test("the review is closed", async () => {
    await controller.goto(review);
    expect(await submitForm(controller, 'input[name="action"][value="close"]')).toContain("Review closed");
  });
});
