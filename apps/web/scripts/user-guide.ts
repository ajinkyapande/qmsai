/**
 * PDF user guide (PROTOTYPE tooling).
 *
 *   screens  Walks the whole document-control workflow in a real (headless) Chrome against a running app with
 *            freshly seeded demo data and saves one screenshot per step to docs/user-guide/screenshots/.
 *            Usage: pnpm --filter @qms/web seed && pnpm --filter @qms/web dev, then pnpm --filter @qms/web guide:screens
 *   screens2 After the smoke test has created records in every Phase 2 module, opens each register and record and
 *            saves a screenshot (read-only). Usage: guide:screens, then smoke, then guide:screens2.
 *   pdf      Renders docs/user-guide/QMS-User-Guide.md (with the screenshots) to docs/user-guide/QMS-User-Guide.pdf.
 *            Runs on every commit that changes the app or the guide (.githooks/pre-commit).
 *
 * Needs Google Chrome (CHROME_PATH overrides the macOS default location).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { marked } from "marked";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const GUIDE_DIR = path.join(ROOT, "docs/user-guide");
const SHOTS = path.join(GUIDE_DIR, "screenshots");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const launch = (): Promise<Browser> => puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-first-run"] });

// ---------------------------------------------------------------- screens

const passwords = Object.fromEntries(
  readFileSync(path.join(ROOT, "apps/web/.demo-credentials.local"), "utf8")
    .split("\n")
    .map((line) => /(\S+@\S+)\s+(\S+)/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [m[1] as string, m[2] as string]),
);
const pw = (who: string): string => {
  const p = passwords[`${who}@qms-demo.example`];
  if (p === undefined) throw new Error(`no credentials for ${who}; run the seed first`);
  return p;
};

async function shot(page: Page, name: string, target?: string): Promise<void> {
  const file = path.join(SHOTS, `${name}.png`) as `${string}.png`;
  if (target === undefined) {
    await page.screenshot({ path: file });
  } else {
    // Screenshot the card that contains `target` (a text inside it).
    const card = await page.waitForSelector(`xpath///*[contains(@class,"card") and .//*[contains(normalize-space(.), "${target}")]][last()]`);
    if (card === null) throw new Error(`no card containing "${target}"`);
    await card.scrollIntoView();
    await card.screenshot({ path: file });
  }
  console.log(`  shot ${name}`);
}

/** Waits until a server action has redirected (URL changed) and the page has settled. */
async function afterSubmit(page: Page, before: string, click: () => Promise<void>): Promise<string> {
  await click();
  await page.waitForFunction((prev) => location.href !== prev, { timeout: 30_000 }, before);
  await page.waitForNetworkIdle({ idleTime: 300 });
  const error = await page.$eval("body", (b) => b.querySelector(".alert.error")?.textContent ?? null);
  if (error !== null) throw new Error(`refused at ${page.url()}: ${error}`);
  return page.url();
}

/** Fills and submits the form that contains the element matched by `marker`. */
async function submitForm(page: Page, marker: string, values: Record<string, string | boolean>): Promise<string> {
  const form = await page.waitForSelector(`form:has(${marker})`);
  if (form === null) throw new Error(`no form with ${marker}`);
  for (const [name, value] of Object.entries(values)) {
    const radios = await form.$$(`input[type="radio"][name="${name}"]`);
    if (radios.length > 0) {
      for (const r of radios) if ((await r.evaluate((el) => (el as HTMLInputElement).value)) === String(value)) await r.click();
      continue;
    }
    const field = await form.$(`[name="${name}"]`);
    if (field === null) throw new Error(`no field ${name} in form with ${marker}`);
    const tag = await field.evaluate((el) => `${el.tagName}:${(el as HTMLInputElement).type}`);
    if (tag === "SELECT:select-one") await field.select(String(value));
    else if (tag === "INPUT:checkbox") {
      const checked = await field.evaluate((el) => (el as HTMLInputElement).checked);
      if (checked !== value) await field.click();
    } else {
      await field.evaluate((el) => ((el as HTMLInputElement).value = ""));
      await field.type(String(value));
    }
  }
  const button = await form.$('button[type="submit"]');
  if (button === null) throw new Error(`no submit button in form with ${marker}`);
  return afterSubmit(page, page.url(), () => button.click());
}

async function signIn(browser: Browser, who: string): Promise<Page> {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 860 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await submitForm(page, 'input[name="email"]', { email: `${who}@qms-demo.example`, password: pw(who) });
  return page;
}

const SECTIONS: Record<string, string> = {
  purpose: "To lay down the procedure for gowning before entry into the ISO 7 cleanroom.",
  scope: "All personnel and visitors entering the reel and pouch cleanroom.",
  responsibility: "Production supervisor: ensures compliance. QA: monitors gowning practice.",
  procedure: "7.1.1 Remove jewellery and outer garments in the change room.\n7.1.2 Wash and dry hands.\n7.1.3 Put on the cleanroom coverall, hood, mask and shoe covers in that order.",
  annexures: "Gowning sequence poster",
};
const NOT_APPLICABLE = ["definition", "health_safety", "material", "calibrations", "process_map", "reference", "cross_reference"];

async function screens(): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  const browser = await launch();
  try {
    const anon = await (await browser.createBrowserContext()).newPage();
    await anon.setViewport({ width: 1280, height: 860 });
    await anon.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
    await shot(anon, "01-sign-in");

    const author = await signIn(browser, "author");
    await shot(author, "02-dashboard");
    await author.goto(`${BASE}/documents`, { waitUntil: "networkidle0" });
    await shot(author, "03-documents");
    await shot(author, "04-new-document", "New document");
    const docUrl = (
      await submitForm(author, 'input[name="title"]', { typeCode: "SOP", department: "QA", title: "Cleanroom Gowning" })
    ).split("?")[0] as string;
    await shot(author, "05-new-draft");

    for (const [key, value] of Object.entries(SECTIONS)) {
      await submitForm(author, `input[name="sectionKey"][value="${key}"]`, { value });
      if (key === "procedure") await shot(author, "06-section-saved", "Procedure");
    }
    for (const key of NOT_APPLICABLE) {
      await submitForm(author, `input[name="sectionKey"][value="${key}"]`, { notApplicable: true });
    }
    await author.goto(docUrl, { waitUntil: "networkidle0" });
    await shot(author, "07-submit", "Password");
    await submitForm(author, 'input[name="action"][value="submit"]', { password: pw("author") });
    await shot(author, "08-in-review");

    const checker = await signIn(browser, "checker");
    await shot(checker, "09-checker-tasks", "My tasks");
    const topbar = await checker.$(".topbar");
    await topbar?.screenshot({ path: path.join(SHOTS, "24-bell.png") as `${string}.png` });
    console.log("  shot 24-bell");
    await checker.goto(`${BASE}/notifications`, { waitUntil: "networkidle0" });
    await shot(checker, "25-notifications");
    await checker.goto(docUrl, { waitUntil: "networkidle0" });
    await shot(checker, "10-check", "Password");
    await submitForm(checker, 'input[name="action"][value="check"]', { password: pw("checker") });

    const approver = await signIn(browser, "approver");
    await approver.goto(docUrl, { waitUntil: "networkidle0" });
    await shot(approver, "11-approve", "Effective date");
    await submitForm(approver, 'input[name="action"][value="approve"]', { password: pw("approver") });
    await approver.setViewport({ width: 1280, height: 1100 });
    await shot(approver, "12-effective");
    await shot(approver, "13-signatures", "Approved for issue");
    // The approved PDF (DOC-REQ-060): fetched with the approver's session, first page converted to an image.
    const pdfBase64 = await approver.evaluate(async (url) => {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    }, `${docUrl}/pdf`);
    const pdfFile = path.join(SHOTS, "approved.pdf");
    writeFileSync(pdfFile, Buffer.from(pdfBase64, "base64"));
    execFileSync("pdftoppm", ["-r", "110", "-png", "-f", "1", "-l", "1", "-singlefile", pdfFile, path.join(SHOTS, "29-pdf")]);
    rmSync(pdfFile);
    console.log("  shot 29-pdf");

    // Training (PEO): the approval assigned training to everyone the training matrix names.
    const trainer = await signIn(browser, "trainer");
    await trainer.setViewport({ width: 1280, height: 1000 });
    await trainer.goto(docUrl, { waitUntil: "networkidle0" });
    await submitForm(trainer, 'textarea[name="questions"]', {
      questions: [
        "TF | Jewellery is removed before gowning. | true | 2",
        "TF | Shoe covers are put on first. | false | 2",
        "FILL | Hands are washed and ____ before gowning. | dried | 2",
      ].join("\n"),
    });
    await shot(trainer, "18-question-bank", "Assessment questions");
    await author.goto(`${BASE}/training`, { waitUntil: "networkidle0" });
    await shot(author, "19-my-training");
    const startLink = await author.$eval('a[href^="/training/"]', (a) => (a as HTMLAnchorElement).href);
    await author.goto(startLink, { waitUntil: "networkidle0" });
    await author.setViewport({ width: 1280, height: 1150 });
    const qIds = await author.$$eval('input[name^="q_"]', (els) => [...new Set(els.map((e) => (e as HTMLInputElement).name))]);
    const answers: Record<string, string> = { [qIds[0] as string]: "true", [qIds[1] as string]: "false", [qIds[2] as string]: "Dried" };
    for (const [name, value] of Object.entries(answers)) {
      const radio = await author.$(`input[type="radio"][name="${name}"][value="${value}"]`);
      if (radio !== null) await radio.click();
      else await author.type(`input[name="${name}"]`, value);
    }
    await author.type('input[name="password"]', pw("author"));
    await shot(author, "20-assessment");
    await afterSubmit(author, author.url(), () => author.click('form:has(input[name="assignmentId"]) button[type="submit"]'));
    await shot(author, "21-attempt-result");
    await author.setViewport({ width: 1280, height: 860 });
    await trainer.goto(`${BASE}/training`, { waitUntil: "networkidle0" });
    await shot(trainer, "22-verify", "Waiting for my verification");
    await submitForm(trainer, 'input[name="assignmentId"]', { password: pw("trainer") });
    await trainer.goto(docUrl, { waitUntil: "networkidle0" });
    await shot(trainer, "23-training-record", "Verified by");

    const reviewer = await signIn(browser, "reviewer");
    await reviewer.goto(docUrl, { waitUntil: "networkidle0" });
    await shot(reviewer, "14-periodic-review", "Record review");
    // The new draft belongs to its author's workflow (DOC-REQ-050): the reviewer is redirected to a page they may not
    // open, so the draft is shown from the author's side.
    const draftUrl = await submitForm(reviewer, 'select[name="outcome"]', { outcome: "no_change", password: pw("reviewer") }).catch((e: Error) => {
      const m = /refused at (\S+?)\?ok=[^:]*: permission denied: this revision is not effective yet/.exec(e.message);
      if (m === null) throw e;
      return m[1] as string;
    });
    await author.goto(draftUrl.split("?")[0] as string, { waitUntil: "networkidle0" });
    await shot(author, "15-periodic-draft");


    // Administration: invite a user; the invitation link opens the choose-password page.
    const adminPage = await signIn(browser, "admin");
    await adminPage.goto(`${BASE}/admin/users`, { waitUntil: "networkidle0" });
    await adminPage.evaluate(() => document.querySelector("form#invite")?.closest("details")?.setAttribute("open", ""));
    await adminPage.type('form#invite input[name="name"]', "Neha Sharma");
    const invitee = `neha.${Date.now()}@qms-demo.example`;
    await adminPage.type('form#invite input[name="email"]', invitee);
    const checkerRole = await adminPage.$('form#invite input[name="roleKeys"][value="checker"]');
    await checkerRole?.click();
    await shot(adminPage, "26-invite", "Invite a user");
    await afterSubmit(adminPage, adminPage.url(), () => adminPage.click('form#invite button[type="submit"]'));
    await shot(adminPage, "27-users");
    const outbox = readFileSync(path.join(ROOT, "apps/web/.mail-outbox.local"), "utf8").split("\n").filter((l) => l.includes(invitee)).at(-1) ?? "";
    const link = /(https?:\/\/\S+\/api\/auth\/reset-password\/[^\s"\\]+)/.exec(outbox)?.[1];
    if (link === undefined) throw new Error("no invitation link in the local mail outbox");
    const visitor = await (await browser.createBrowserContext()).newPage();
    await visitor.setViewport({ width: 1280, height: 860 });
    await visitor.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    await visitor.goto(link, { waitUntil: "networkidle0" });
    await shot(visitor, "28-set-password");

    await author.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
    await author.goto(`${BASE}/`, { waitUntil: "networkidle0" });
    await shot(author, "16-dark-mode");
    await author.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    await author.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 });
    await author.goto(`${BASE}/documents`, { waitUntil: "networkidle0" });
    await shot(author, "17-mobile");
  } finally {
    await browser.close();
  }
}

// ---------------------------------------------------------------- screens2

/**
 * Phase 2 screens (read-only): after `pnpm --filter @qms/web smoke` has created records in every Phase 2 module, opens
 * each register and its first record as the user who works with it and saves a screenshot.
 */
async function screens2(): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  const browser = await launch();
  const open = async (page: Page, url: string) => {
    await page.goto(`${BASE}${url}`, { waitUntil: "networkidle0" });
  };
  /** Opens the first link starting with `prefix` (a detail page) found on `list`. */
  const first = async (page: Page, list: string, prefix: string) => {
    await open(page, list);
    const href = await page.$$eval(`a[href^="${prefix}"]`, (as, p) => as.map((a) => a.getAttribute("href") as string).find((h) => new RegExp(`^${p}[0-9a-f-]{36}$`).test(h)) ?? null, prefix);
    if (href === null) throw new Error(`no record link ${prefix}… on ${list}; run the smoke test first`);
    await open(page, href);
  };
  try {
    const controller = await signIn(browser, "controller");
    const approver = await signIn(browser, "approver");
    const checker = await signIn(browser, "checker");
    const author = await signIn(browser, "author");
    const reviewer = await signIn(browser, "reviewer");
    const trainer = await signIn(browser, "trainer");

    await open(trainer, "/profile");
    await shot(trainer, "30-profile");
    await open(author, "/");
    await shot(author, "31-dashboard-phase2");

    await open(author, "/changes");
    await shot(author, "32-changes");
    await first(author, "/changes", "/changes/");
    await shot(author, "33-change");

    await open(controller, "/policy");
    await shot(controller, "34-policy");
    await first(controller, "/objectives", "/objectives/");
    await shot(controller, "35-objective");
    await open(controller, "/objectives");
    await shot(controller, "36-objectives");
    await open(controller, "/organisation");
    await shot(controller, "37-organisation");
    await open(controller, "/communications");
    await shot(controller, "38-communications");

    await open(author, "/suppliers");
    await shot(author, "39-suppliers");
    await first(author, "/suppliers", "/suppliers/");
    await shot(author, "40-supplier");

    await open(checker, "/quality");
    await shot(checker, "41-quality");
    await first(checker, "/quality", "/quality/nc/");
    await shot(checker, "42-ncr");
    await first(checker, "/quality", "/quality/capa/");
    await shot(checker, "43-capa");
    await open(approver, `/quality/audits?year=2026`);
    await shot(approver, "44-audits");
    await first(reviewer, "/quality/audits?year=2026", "/quality/audit/");
    await shot(reviewer, "45-audit");

    await open(checker, "/complaints");
    await shot(checker, "46-complaints");
    await first(checker, "/complaints", "/complaints/");
    await shot(checker, "47-complaint");
    await first(approver, "/complaints", "/complaints/reports/");
    await shot(approver, "48-report");
    await first(checker, "/notices", "/notices/");
    await shot(checker, "49-notice");

    await first(controller, "/reviews", "/reviews/");
    await shot(controller, "50-review");

    // Phase 3
    const engineer = reviewer;
    await open(engineer, "/equipment");
    await shot(engineer, "51-equipment");
    await first(engineer, "/equipment", "/equipment/");
    await shot(engineer, "52-equipment-item");
    await open(engineer, "/environment");
    await shot(engineer, "53-environment");
    await first(approver, "/environment", "/environment/excursions/");
    await shot(approver, "54-excursion");
    await open(engineer, "/validation");
    await shot(engineer, "55-validation");
    await first(engineer, "/validation", "/validation/");
    await shot(engineer, "56-validation-item");
    await open(author, "/production");
    await shot(author, "57-production");
    await first(author, "/production", "/production/");
    await shot(author, "58-batch");
    await open(author, "/design");
    await shot(author, "59-design");
    await first(author, "/design", "/design/");
    await shot(author, "60-design-project");
  } finally {
    await browser.close();
  }
}

// ---------------------------------------------------------------- pdf

const CSS = `
  @page { size: A4; margin: 18mm 16mm 20mm; }
  body { font: 10.5pt/1.5 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #1c2430; }
  h1 { font-size: 24pt; margin: 0 0 4mm; color: #0f3d5e; }
  h2 { font-size: 15pt; color: #0f3d5e; border-bottom: 1.5pt solid #d5dde6; padding-bottom: 1.5mm; margin-top: 9mm; break-after: avoid; }
  h2.chapter { break-before: page; margin-top: 0; }
  h3 { font-size: 12pt; margin-top: 6mm; break-after: avoid; }
  table { border-collapse: collapse; width: 100%; margin: 3mm 0; font-size: 9.5pt; break-inside: avoid; }
  th, td { border: 0.75pt solid #c9d3de; padding: 1.5mm 2mm; text-align: left; vertical-align: top; }
  th { background: #eef3f8; }
  code { font: 9pt ui-monospace, Menlo, monospace; background: #f1f4f8; padding: 0 1mm; border-radius: 1mm; }
  img { display: block; max-width: 100%; max-height: 120mm; margin: 3mm auto; border: 0.75pt solid #c9d3de; border-radius: 2mm; }
  img[alt*="mobile"] { max-height: 150mm; }
  p:has(> img) { break-inside: avoid; text-align: center; }
  blockquote { margin: 3mm 0; padding: 2mm 4mm; border-left: 3pt solid #e0a100; background: #fff8e6; }
  .cover { height: 240mm; display: flex; flex-direction: column; justify-content: center; }
  .cover .meta { color: #5b6b7d; margin-top: 6mm; }
`;

function gitInfo(): string {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
    const branch = execFileSync("git", ["branch", "--show-current"], { cwd: ROOT, encoding: "utf8" }).trim();
    return `branch ${branch}, after commit ${sha}`;
  } catch {
    return "outside git";
  }
}

async function pdf(): Promise<void> {
  const source = readFileSync(path.join(GUIDE_DIR, "QMS-User-Guide.md"), "utf8");
  const date = new Date().toISOString().slice(0, 10);
  let html = await marked.parse(source.replace("{{BUILD}}", `${date} · ${gitInfo()}`));
  // Images are embedded so the PDF needs nothing else; every chapter (h2) after the cover starts a new page.
  html = html.replace(/<img src="([^"]+)"/g, (_m, src: string) => {
    const data = readFileSync(path.join(GUIDE_DIR, src)).toString("base64");
    return `<img src="data:image/png;base64,${data}"`;
  });
  html = html.replace(/<h2>/g, '<h2 class="chapter">');
  const document = `<!doctype html><html><head><meta charset="utf-8"><title>QMS User Guide</title><style>${CSS}</style></head><body>${html}</body></html>`;
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent(document, { waitUntil: "load" });
    const out = path.join(GUIDE_DIR, "QMS-User-Guide.pdf");
    const bytes = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="font-size:7.5pt;color:#6b7a8c;width:100%;padding:0 16mm;display:flex;justify-content:space-between">
        <span>QMS user guide — prototype, not validated</span><span>page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: "18mm", bottom: "20mm", left: "16mm", right: "16mm" },
    });
    writeFileSync(out, bytes);
    console.log(`wrote ${path.relative(ROOT, out)} (${Math.round(bytes.length / 1024)} KB)`);
  } finally {
    await browser.close();
  }
}

const mode = process.argv[2];
if (mode === "screens") await screens();
else if (mode === "screens2") await screens2();
else if (mode === "pdf") await pdf();
else throw new Error("usage: user-guide.ts screens|screens2|pdf");
