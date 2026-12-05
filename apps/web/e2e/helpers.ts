import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

export const ROLES = ["admin", "author", "checker", "approver", "reviewer", "trainer", "controller"] as const;
export type Role = (typeof ROLES)[number];

// CREDENTIALS_FILE points the tests at another set of logins (for example .demo-credentials.vercel.local for the live demo).
const credentialsFile = path.resolve(import.meta.dirname, "..", process.env.CREDENTIALS_FILE ?? ".demo-credentials.local");
const passwords: Record<string, string> = Object.fromEntries(
  readFileSync(credentialsFile, "utf8")
    .split("\n")
    .map((line) => /(\S+@qms-demo\.example)\s+(\S+)/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [m[1] as string, m[2] as string]),
);
export const emailOf = (role: Role): string => `${role}@qms-demo.example`;
export const passwordOf = (role: Role): string => {
  const p = passwords[emailOf(role)];
  if (p === undefined) throw new Error(`no demo password for ${role}: run the seed (pnpm e2e does)`);
  return p;
};

/** A signed-in browser session for one role (its own cookies, so several roles can act in one test). */
export async function session(browser: Browser, role: Role): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, role);
  await page.waitForURL("/");
  return { context, page };
}

export async function signIn(page: Page, role: Role, password = passwordOf(role)): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(emailOf(role));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

/** Visible text of the main content, without the menu: assertions about a page should not match the sidebar. */
export const content = (page: Page) => page.locator(".content");

/** The message shown after an action: a banner, or a note beside the field it is about (the two are the same sentence). */
export async function flashText(page: Page): Promise<string> {
  const any = page.locator(".alert.error, .alert.ok, .field-error");
  for (let attempt = 0; attempt < 5; attempt++) {
    if ((await any.count()) === 0) {
      if (!page.url().includes("error=")) return "";
      await page.waitForTimeout(150); // the note beside a field is placed just after the page loads
      continue;
    }
    const text = await any.first().textContent({ timeout: 2000 }).catch(() => null);
    if (text !== null) return text.replace(/\s+/g, " ").trim();
  }
  return "";
}

export async function expectFlash(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator(".alert.error, .alert.ok, .field-error").first()).toContainText(text);
}

/**
 * Fills the form that contains `marker` (a CSS selector) by field NAME and submits it, like a person would: selects are
 * chosen, boxes ticked ("yes"), everything else typed. `password` is signed in as `role` when given as a Role name
 * through `signAs`. Resolves after the page that the server redirects to has loaded; returns its banner text.
 */
export async function submitForm(page: Page, marker: string | Locator, values: Record<string, string | boolean> = {}, signAs?: Role): Promise<string> {
  const form = typeof marker === "string" ? page.locator("form").filter({ has: page.locator(marker) }).first() : marker.first();
  await expect(form, `a form with ${String(marker)}`).toHaveCount(1);
  // Forms inside a collapsed <details> section are opened first, as a person would click the summary.
  await form.evaluate((el) => {
    for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  });
  await expect(form, `a form with ${String(marker)}`).toBeVisible();
  const all = signAs === undefined ? values : { ...values, password: passwordOf(signAs) };
  let submit = form.locator('button[type="submit"]').first();
  for (const [name, value] of Object.entries(all)) {
    const field = form.locator(`[name="${name}"]`).first();
    await expect(field, `field ${name}`).toHaveCount(1);
    // A named button with this value is the way to choose between several submit buttons.
    const buttons = form.locator(`button[name="${name}"]`);
    if ((await buttons.count()) > 0) {
      const index = (await buttons.evaluateAll((all) => all.map((b) => (b as HTMLButtonElement).value))).indexOf(String(value));
      if (index >= 0) {
        submit = buttons.nth(index);
        continue;
      }
    }
    const kind = await field.evaluate((e) => `${e.tagName}:${(e as HTMLInputElement).type}`);
    if (kind.startsWith("SELECT")) {
      const byValue = (await field.locator(`option[value="${String(value)}"]`).count()) > 0;
      await field.selectOption(byValue ? { value: String(value) } : { label: String(value) });
    }
    else if (kind.endsWith("checkbox")) {
      // A flag ("yes"/true) ticks a lone box; any other value ticks the box of a group that has that value.
      const flag = value === true || value === "yes" || value === false || value === "no";
      if (flag) await field.setChecked(value === true || value === "yes");
      else await form.locator(`[name="${name}"][value="${String(value)}"]`).check();
    }
    else if (kind.endsWith("radio")) await form.locator(`[name="${name}"][value="${String(value)}"]`).check();
    else await field.fill(String(value));
  }
  const navigated = page.waitForEvent("framenavigated", (f) => f === page.mainFrame());
  await submit.click();
  await navigated;
  await page.waitForLoadState("load");
  return flashText(page);
}

/** A unique suffix so repeated runs against the same database do not collide on names. */
export const unique = (): string => Date.now().toString(36).slice(-5);

export const SECTIONS: Record<string, string> = {
  purpose: "To lay down the procedure for gowning before entry into the ISO 7 cleanroom.",
  scope: "All personnel and visitors entering the reel and pouch cleanroom.",
  responsibility: "Production supervisor: ensures compliance. QA: monitors gowning practice.",
  procedure: "7.1.1 Remove jewellery and outer garments in the change room.\n7.1.2 Wash and dry hands.\n7.1.3 Put on the cleanroom coverall, hood, mask and shoe covers in that order.",
  annexures: "Gowning sequence poster",
};
export const NOT_APPLICABLE = ["definition", "health_safety", "material", "calibrations", "process_map", "reference", "cross_reference"];

/** Author creates an SOP draft and fills every section. Returns the document's URL path. */
export async function createDraft(author: Page, title: string): Promise<string> {
  await author.goto("/documents");
  await submitForm(author, 'input[name="title"]', { typeCode: "SOP", department: "QA", title });
  const url = new URL(author.url()).pathname;
  for (const [key, value] of Object.entries(SECTIONS)) await submitForm(author, `input[name="sectionKey"][value="${key}"]`, { value });
  for (const key of NOT_APPLICABLE) await submitForm(author, `input[name="sectionKey"][value="${key}"]`, { notApplicable: true });
  await author.goto(url);
  return url;
}

/** Full three-person approval: returns the path of an effective SOP. */
export async function createEffectiveDocument(browser: Browser, title: string): Promise<string> {
  const author = await session(browser, "author");
  const url = await createDraft(author.page, title);
  await submitForm(author.page, 'input[name="action"][value="submit"]', {}, "author");
  const checker = await session(browser, "checker");
  await checker.page.goto(url);
  await submitForm(checker.page, 'input[name="action"][value="check"]', {}, "checker");
  const approver = await session(browser, "approver");
  await approver.page.goto(url);
  await submitForm(approver.page, 'input[name="action"][value="approve"]', {}, "approver");
  for (const s of [author, checker, approver]) await s.context.close();
  return url;
}

/** Engineering registers a measuring instrument and metrology signs a good calibration. Returns its RGI-EQ number. */
export async function registerInstrument(browser: Browser, name: string): Promise<string> {
  const eng = await session(browser, "reviewer");
  await eng.page.goto("/equipment");
  await submitForm(eng.page, '[name="accuracy"]', { name, kind: "measuring", location: "QC lab", responsibleUserId: "Chetan Checker", range: "0-50 N", accuracy: "+/-0.5 N", calibrationMonths: "12", calibrationDue: "2027-01-31" });
  const equipmentUrl = new URL(eng.page.url()).pathname;
  const number = /RGI-EQ-\d+/.exec(await eng.page.locator(".content").innerText())?.[0] as string;
  const metrology = await session(browser, "checker");
  await metrology.page.goto(equipmentUrl);
  await submitForm(metrology.page, '[name="certificateRef"]', { performedOn: "2026-12-01", provider: "Universal Calibration", certificateRef: `UC/${unique()}`, asFoundOk: "yes", asLeft: "Within +/-0.3 N" }, "checker");
  await eng.context.close();
  await metrology.context.close();
  return number;
}

/**
 * Fills EVERY visible field of a form (required and optional), so a test can prove that each field accepts data and is
 * saved. Values in `given` are used as they are; every other field gets a recognisable value (`FULL <name>` for text,
 * a number, a date, the first real option of a select, the first box of a group). Returns the typed text values, to
 * look for on the page that follows. Fails if any visible field is left empty or does not hold what was typed.
 */
export async function fillEveryField(form: Locator, given: Record<string, string> = {}): Promise<Record<string, string>> {
  await form.evaluate((el) => {
    for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  });
  const fields = await form.locator("input:not([type=hidden]):not([type=submit]):not([type=password]), select, textarea").evaluateAll((els) =>
    els.map((e) => {
      const el = e as HTMLInputElement;
      return { name: el.name, tag: el.tagName, type: el.type, readOnly: el.readOnly, disabled: el.disabled, visible: !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) };
    }),
  );
  const typed: Record<string, string> = {};
  const seenGroups = new Set<string>();
  const nothingToChoose = new Set<string>(); // a select whose list is empty (for example no parent document exists yet)
  for (const f of fields) {
    if (!f.name || f.disabled || f.readOnly || !f.visible) continue;
    const field = form.locator(`[name="${f.name}"]`).first();
    if (given[f.name] === "__skip__") {
      nothingToChoose.add(f.name); // deliberately left alone (a field that does not apply to this case)
      continue;
    }
    if (f.tag === "SELECT") {
      const options = await field.locator("option").evaluateAll((os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, label: o.textContent ?? "" })).filter((o) => o.value !== ""));
      const wanted = given[f.name];
      if (options.length === 0) {
        nothingToChoose.add(f.name);
        continue;
      }
      const pick = wanted === undefined ? options[0] : options.find((o) => o.value === wanted || o.label.trim() === wanted);
      expect(pick, `an option for select ${f.name}`).toBeTruthy();
      await field.selectOption({ value: (pick as { value: string }).value });
    } else if (f.type === "checkbox" || f.type === "radio") {
      if (seenGroups.has(f.name)) continue;
      seenGroups.add(f.name);
      const boxes = form.locator(`[name="${f.name}"]`);
      const wanted = given[f.name];
      if (wanted !== undefined) await form.locator(`[name="${f.name}"][value="${wanted}"]`).check();
      else await boxes.first().check();
    } else {
      const value =
        given[f.name] ??
        (f.type === "number" ? "5" : f.type === "date" ? "2027-02-15" : f.type === "datetime-local" ? "2027-02-15T09:30" : f.type === "email" ? "full.fields@qms-demo.example" : f.tag === "TEXTAREA" ? `FULL ${f.name} line one\nFULL ${f.name} line two` : `FULL ${f.name}`);
      await field.fill(value);
      if (f.type === "text" || f.tag === "TEXTAREA") typed[f.name] = value;
    }
  }
  // Nothing visible may be left empty.
  const empty = await form.locator("input:not([type=hidden]):not([type=submit]):not([type=password]):not([type=checkbox]):not([type=radio]), textarea, select").evaluateAll((els) =>
    els.filter((e) => (e as HTMLInputElement).name && !(e as HTMLInputElement).readOnly && !(e as HTMLInputElement).disabled && (e.getClientRects().length > 0) && (e as HTMLInputElement).value === "").map((e) => (e as HTMLInputElement).name),
  );
  expect(empty.filter((n) => !nothingToChoose.has(n)), "fields left empty").toEqual([]);
  return typed;
}
