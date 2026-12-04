import { expect, test, type Page } from "@playwright/test";
import { session, submitForm, unique } from "./helpers";

/** Change control (MGT): raise, assess by each function, approve, complete the checklist, close. */
test.describe.configure({ mode: "serial" });

let author: Page, qa: Page, production: Page, qaHead: Page, url = "", number = "";

test.beforeAll(async ({ browser }) => {
  author = (await session(browser, "author")).page;
  qa = (await session(browser, "checker")).page;
  production = (await session(browser, "reviewer")).page;
  qaHead = (await session(browser, "approver")).page;
});
test.afterAll(async () => {
  for (const p of [author, qa, production, qaHead]) await p.context().close();
});

const assessment = { qmsImpact: "SOP for pouch sealing needs the new set point.", deviceImpact: "None: inside the validated range.", authorityNotification: "no" };

test("the author raises a change request and gets an RGI-CC number", async () => {
  await author.goto("/changes");
  const banner = await submitForm(author, '[name="riskAssessment"]', {
    typeCode: "PROCESS", title: `Raise pouch sealing temperature ${unique()}`, description: "Sealing temperature from 160 to 170 C on line 2.",
    reason: "Seal strength below specification on the new film lot.", impacted: "Pouch sealing\n7.5.6", riskAssessment: "Low: 170 C is inside the validated range.",
    targetDate: "2027-03-31", resources: "Production engineer, 2 days",
  });
  url = new URL(author.url()).pathname;
  number = /RGI-CC-\d+/.exec(banner + (await author.locator(".content").innerText()))?.[0] as string;
  expect(url).toMatch(/^\/changes\/[0-9a-f-]{36}$/);
  expect(number).toBeTruthy();
});

test("the author signs and submits it for impact assessment", async () => {
  await author.goto(url);
  expect(await submitForm(author, 'input[name="action"][value="submit"]', {}, "author")).toContain("Submitted for impact assessment");
});

test("QA sees an assessment task, and approval is refused before every function has assessed", async () => {
  await qa.goto("/changes");
  await expect(qa.locator(".content")).toContainText("Assess impact");
  await qaHead.goto(url);
  expect(await submitForm(qaHead, 'input[name="action"][value="approve"]', {}, "approver")).toContain("must sign its impact assessment");
});

test("an assessment signed with a wrong password is rejected; then QA and Production sign theirs", async () => {
  await qa.goto(url);
  const bad = await submitForm(qa, 'input[name="functionKey"][value="qa"]', { ...assessment, password: "wrong-password" });
  expect(bad).toContain("password was not accepted");
  await qa.goto(url);
  expect(await submitForm(qa, 'input[name="functionKey"][value="qa"]', assessment, "checker")).toContain("Impact assessment signed");
  await production.goto(url);
  expect(await submitForm(production, 'input[name="functionKey"][value="production"]', assessment, "reviewer")).toContain("Impact assessment signed");
});

test("the QA Head approves with a signature and the action checklist is generated", async () => {
  await qaHead.goto(url);
  expect(await submitForm(qaHead, 'input[name="action"][value="approve"]', {}, "approver")).toContain("Approved for implementation");
  await expect(qaHead.locator('input[name="actionId"]').first()).toHaveCount(1);
});

test("an extra action can be added, and closing is refused while actions are open", async () => {
  await qaHead.goto(url);
  expect(await submitForm(qaHead, '[name="ownerUserId"]', { kind: "other", title: "Update the line 2 set-point label", ownerUserId: "Asha Author" })).toContain("Action added");
  const early = await submitForm(qaHead, 'input[name="action"][value="close"]', { closureEvidence: "too early" }, "approver");
  expect(early).toContain("Complete or cancel every action");
});

test("the owner completes every action with evidence", async () => {
  await author.goto(url);
  const ids = await author.locator('input[name="actionId"]').evaluateAll((els) => [...new Set(els.map((e) => (e as HTMLInputElement).value))]);
  expect(ids).toHaveLength(4);
  for (const id of ids) {
    await author.goto(url);
    expect(await submitForm(author, `input[name="actionId"][value="${id}"]`, { evidence: "Done in the e2e run", mode: "complete" })).toContain("Action completed");
  }
});

test("the QA Head is asked to close; closing with evidence signs and the register shows Closed", async () => {
  await qaHead.goto("/");
  await expect(qaHead.locator(".content")).toContainText("Close change");
  await qaHead.goto(url);
  expect(await submitForm(qaHead, 'input[name="action"][value="close"]', { closureEvidence: "Seal strength verified on three lots." }, "approver")).toContain("Closed.");
  await author.goto("/changes");
  await expect(author.locator("tr, li").filter({ hasText: number }).first()).toContainText("Closed");
  await author.goto(url);
  await expect(author.locator(".content")).toContainText("Seal strength verified");
});
