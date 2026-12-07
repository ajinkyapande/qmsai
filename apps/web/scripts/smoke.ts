/**
 * End-to-end smoke test of the PROTOTYPE UI against a running dev server (pnpm dev) with seeded demo data.
 * Drives the real forms like a browser without JavaScript: create an SOP, fill sections, then
 * submit (author) -> check (checker) -> approve (approver) -> training (trainer, author) -> periodic review (reviewer),
 * then a change request through impact assessment, approval, actions and closure (MGT), and checks the refusals in between.
 * Usage: pnpm --filter @qms/web smoke   (BASE_URL defaults to http://localhost:3000)
 */
import { existsSync, readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
/** Locally, mails are written to apps/web/.mail-outbox.local, so invitation links can be followed. */
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE);
const OUTBOX = new URL("../.mail-outbox.local", import.meta.url);
/** Logins come from the seed's credentials file: "<name> <email> <password> <description>". */
const LOGINS = Object.fromEntries(
  // SMOKE_CREDENTIALS (relative to scripts/) selects another logins file, e.g. the live demo's.
  readFileSync(new URL(process.env.SMOKE_CREDENTIALS ?? "../.demo-credentials.local", import.meta.url), "utf8")
    .split("\n")
    .map((line) => /(\S+@\S+)\s+(\S+)/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [m[1] as string, m[2] as string]),
);
const passwordOf = (email: string): string => {
  const p = LOGINS[email];
  if (p === undefined) throw new Error(`no credentials for ${email} in .demo-credentials.local`);
  return p;
};

interface Form {
  actionField: string;
  fields: Record<string, string>;
  html: string;
}

function forms(html: string): Form[] {
  return [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => {
    const block = m[0];
    const fields: Record<string, string> = {};
    for (const input of block.matchAll(/<input[^>]*>/g)) {
      const name = /name="([^"]*)"/.exec(input[0])?.[1];
      const value = /value="([^"]*)"/.exec(input[0])?.[1] ?? "";
      // Like a browser: send hidden fields and the default values of text/date inputs (not passwords or checkboxes).
      const hidden = /type="hidden"/.test(input[0]);
      const skip = !hidden && (/type="(password|checkbox|submit)"/.test(input[0]) || !/value="/.test(input[0]));
      if (name && !skip) fields[name] = value.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    }
    const actionField = Object.keys(fields).find((k) => k.startsWith("$ACTION_ID_")) ?? "";
    return { actionField, fields, html: block };
  });
}

class Browser {
  private cookie = "";
  get cookieHeader(): string {
    return this.cookie;
  }
  constructor(private readonly who: string) {}

  async signIn(password = passwordOf(this.who)): Promise<void> {
    let res: Response;
    // Better Auth rate-limits sign-ins per client address in production (HTTP 429): wait and retry like a person would.
    for (let attempt = 0; ; attempt++) {
      res = await fetch(`${BASE}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE },
        body: JSON.stringify({ email: this.who, password }),
      });
      if (res.status !== 429 || attempt >= 5) break;
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
    if (res.status !== 200) throw new Error(`sign-in of ${this.who} failed: ${res.status}`);
    this.cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  }

  async get(path: string): Promise<string> {
    const res = await fetch(`${BASE}${path}`, { headers: { cookie: this.cookie } });
    if (res.status !== 200) throw new Error(`GET ${path}: ${res.status}`);
    return res.text();
  }

  /** Submits a form found on `path` by a predicate; returns the redirect target. Blob values are sent as files. */
  async submit(path: string, pick: (f: Form) => boolean, values: Record<string, string | Blob>): Promise<string> {
    const form = forms(await this.get(path)).find(pick);
    if (!form) throw new Error(`form not found on ${path}`);
    const body = new FormData();
    for (const [k, v] of Object.entries({ ...form.fields, ...values })) {
      if (typeof v === "string") body.append(k, v);
      else body.append(k, v, "smoke.pdf");
    }
    const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { cookie: this.cookie, Origin: BASE }, body, redirect: "manual" });
    const location = res.headers.get("location");
    if (!location) throw new Error(`POST ${path} did not redirect (status ${res.status})`);
    const decoded = decodeURIComponent(location);
    if (COLLECT && decoded.includes("error=")) console.log(`  [refusal] ${decoded.slice(decoded.indexOf("error="))}`);
    return decoded;
  }
}

/** The author's current display name: demo users may be renamed on the profile page, so it is read, not assumed. */
let AUTHOR_NAME = "Asha Author";
const regexEscape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A synthetic SOP in the company's Word layout (no real content). */
function sopDocx(docNumber: string): Blob {
  const p = (xs: string[]) => xs.map((x) => `<w:p><w:r><w:t xml:space="preserve">${x.replace(/&/g, "&amp;")}</w:t></w:r></w:p>`).join("");
  const w = (root: string, xs: string[]) =>
    `<?xml version="1.0"?><w:${root} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${root === "document" ? `<w:body>${p(xs)}</w:body>` : p(xs)}</w:${root}>`;
  const sections = ["PURPOSE:", "Smoke import.", "SCOPE:", "Smoke.", "DEFINITION:", "NA", "HEALTH & SAFETY:", "NA", "RESPONSIBILITY:", "QA.", "MATERIAL:", "NA",
    "PROCEDURE:", "7.1.1 Do it.", "CALIBRATION:", "NA", "PROCESS MAP(S) OR FLOW CHART:", "NA", "REFERENCE:", "NA", "CROSS REFERENCE", "NA", "ANNEXURES:", "NA",
    "REVISION HISTORY:", "Version No.", "Effective date", "Reason for Revision", "00", "01/06/2024", "New issuance"];
  const header = ["SOP No.:", docNumber, "Revision No.:", "00", "Effective Date:", "01/06/2024", "Revision due on:", "31/05/2026", "TITLE: Smoke import"];
  const zip = zipSync({ "word/document.xml": strToU8(w("document", sections)), "word/header1.xml": strToU8(w("hdr", header)) });
  return new Blob([zip], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

const COLLECT = process.env.SMOKE_COLLECT === "1"; // list every failing check instead of stopping at the first
const failures: string[] = [];
function expect(condition: boolean, message: string): void {
  if (!condition) {
    if (!COLLECT) throw new Error(`FAILED: ${message}`);
    failures.push(message);
    console.log(`  FAIL ${message}`);
    return;
  }
  console.log(`  ok  ${message}`);
}

const SECTIONS: Record<string, string> = {
  purpose: "To lay down the procedure for vendor evaluation, monitoring and improvement.",
  scope: "Supply chain management at the manufacturing site.",
  responsibility: "Executive SCM: evaluation. Sr Executive SCM: accountable.",
  procedure: "7.1.1 Identify performance parameters for the vendor.\n7.1.2 Review QC reports for at least three supplies.",
  annexures: "RGI-SOP-SCM-007-F01-00 Vendor Evaluation Report",
};
const NOT_APPLICABLE = ["definition", "health_safety", "material", "calibrations", "process_map", "reference", "cross_reference"];

/**
 * Change control (MGT-REQ-002..008): the author raises and submits a process change, QA (checker) and Production
 * (reviewer) sign their impact assessments, the QA Head (approver) approves, adds an action, the actions are completed
 * with evidence and the QA Head closes the change. Gates and signatures are checked on the way.
 */
async function changeControl(author: Browser, qa: Browser, production: Browser, qaHead: Browser): Promise<void> {
  const raised = await author.submit("/changes", (f) => f.html.includes('name="riskAssessment"'), {
    typeCode: "PROCESS",
    title: "Raise pouch sealing temperature (smoke)",
    description: "Sealing temperature from 160 to 170 °C on line 2.",
    reason: "Seal strength below specification on the new film lot.",
    impacted: "Pouch sealing\n7.5.6",
    riskAssessment: "Low: 170 °C is inside the validated range.",
    targetDate: "2027-03-31",
    resources: "Production engineer, 2 days",
  });
  const page = raised.split("?")[0] as string;
  const number = /RGI-CC-\d+/.exec(raised)?.[0] as string;
  expect(/^\/changes\/[0-9a-f-]{36}$/.test(page) && number !== undefined, `author raised change ${number}`);
  expect((await author.submit(page, (f) => f.fields.action === "submit", { password: passwordOf("author@qms-demo.example") })).includes("Submitted for impact assessment"), "author submitted the change (signed)");
  expect((await qa.get("/changes")).includes("Assess impact"), "QA assessor sees the assessment task");
  const early = await qaHead.submit(page, (f) => f.fields.action === "approve", { password: passwordOf("approver@qms-demo.example") });
  expect(early.includes("must sign its impact assessment"), "approval refused before every function has assessed");
  const assessment = { qmsImpact: "SOP for pouch sealing needs the new set point.", deviceImpact: "None: inside the validated range.", authorityNotification: "no" };
  const badSig = await qa.submit(page, (f) => f.fields.functionKey === "qa", { ...assessment, password: "wrong-password" });
  expect(badSig.includes("password was not accepted"), "assessment refused with a wrong password");
  expect((await qa.submit(page, (f) => f.fields.functionKey === "qa", { ...assessment, password: passwordOf("checker@qms-demo.example") })).includes("Impact assessment signed"), "QA signed its impact assessment");
  expect((await production.submit(page, (f) => f.fields.functionKey === "production", { ...assessment, password: passwordOf("reviewer@qms-demo.example") })).includes("Impact assessment signed"), "Production signed its impact assessment");
  expect((await qaHead.submit(page, (f) => f.fields.action === "approve", { password: passwordOf("approver@qms-demo.example") })).includes("Approved for implementation"), "QA Head approved (signed); checklist generated");
  const authorId = new RegExp(`<option value="([0-9a-f-]{36})">${regexEscape(AUTHOR_NAME)}<`).exec(await qaHead.get(page))?.[1] as string;
  const added = await qaHead.submit(page, (f) => f.html.includes('name="ownerUserId"'), { kind: "other", title: "Update the line 2 set-point label", ownerUserId: authorId });
  expect(added.includes("Action added"), "QA Head added an action");
  const tooEarly = await qaHead.submit(page, (f) => f.fields.action === "close", { closureEvidence: "smoke", password: passwordOf("approver@qms-demo.example") });
  expect(tooEarly.includes("Complete or cancel every action"), "closure refused while actions are open");
  const ids = [...new Set([...(await author.get(page)).matchAll(/name="actionId" value="([0-9a-f-]{36})"/g)].map((m) => m[1] as string))];
  expect(ids.length === 4, "the owner sees four open actions (three from the template, one added)");
  for (const actionId of ids) {
    const r = await author.submit(page, (f) => f.fields.actionId === actionId, { evidence: "Done in smoke", mode: "complete" });
    if (!r.includes("Action completed")) throw new Error(`FAILED: completing action: ${r}`);
  }
  console.log("  ok  author completed every action with evidence");
  expect((await qaHead.get("/")).includes("Close change"), "QA Head is asked to close the change");
  const closed = await qaHead.submit(page, (f) => f.fields.action === "close", { closureEvidence: "Seal strength verified on three lots.", password: passwordOf("approver@qms-demo.example") });
  expect(closed.includes("Closed."), "QA Head closed the change (signed)");
  const register = (await author.get("/changes")).replace(/<!-- -->/g, "");
  expect(new RegExp(`${number}[\\s\\S]*?Closed`).test(register), "register shows the change as closed");
  const finalPage = await author.get(page);
  expect(finalPage.includes("mgt.change.raised") && finalPage.includes("Seal strength verified"), "change page shows closure evidence and audit trail");
}

/**
 * Quality policy and objectives (MGT-REQ-010..015). Live, only pages and refusals are checked so the demo is not filled
 * with smoke data; locally a policy is published and confirmed and an objective gets values.
 */
async function policyAndObjectives(author: Browser, approver: Browser, controller: Browser): Promise<void> {
  const refused = await approver.submit("/policy", (f) => f.html.includes('name="statement"'), { statement: "Smoke policy", password: "wrong-password" });
  expect(refused.includes("password was not accepted"), "policy publication refused without a valid signature");
  expect((await controller.get("/objectives")).includes("New objective"), "Management Representative opens the objectives");
  if (!LOCAL) return;
  const published = await approver.submit("/policy", (f) => f.html.includes('name="statement"'), { statement: "We deliver safe, effective sterilization packaging (smoke).", password: passwordOf("approver@qms-demo.example") });
  expect(published.includes("Published quality policy version"), "top management published the quality policy (signed)");
  expect((await author.get("/")).includes("A new quality policy has been published"), "dashboard asks the author to confirm the policy");
  expect((await author.submit("/policy", (f) => "version" in f.fields, {})).includes("confirmation is recorded"), "author confirmed read and understood");
  expect((await approver.get("/policy")).replace(/<!-- -->/g, "").includes(`${AUTHOR_NAME} (`), "confirmations list shows the author");
  const authorId = new RegExp(`<option value="([0-9a-f-]{36})">${regexEscape(AUTHOR_NAME)}<`).exec(await controller.get("/objectives"))?.[1] as string;
  const defined = await controller.submit("/objectives", (f) => f.html.includes('name="ref"'), {
    ref: `QO-SMOKE-${Date.now()}`, statement: "On-time delivery (smoke)", metric: "Orders delivered on time", unit: "%", direction: "higher", target: "95",
    ownerUserId: authorId, period: "monthly", startDate: "2027-01-01", endDate: "2027-12-31",
  });
  const objective = defined.split("?")[0] as string;
  expect(/^\/objectives\/[0-9a-f-]{36}$/.test(objective) && defined.includes("defined"), "Management Representative defined an objective");
  expect((await author.submit(objective, (f) => f.html.includes('name="actual"'), { periodStart: "2027-01-01", actual: "90" })).includes("Value recorded: red"), "owner recorded a value below target (red)");
  expect((await author.submit(objective, (f) => f.html.includes('name="actual"'), { periodStart: "2027-01-01", actual: "96" })).includes("give a reason"), "a second value needs a correction reason");
  expect((await author.submit(objective, (f) => f.html.includes('name="actual"'), { periodStart: "2027-01-01", actual: "96", reason: "Late entry corrected" })).includes("Value recorded: green"), "owner corrected the value with a reason");
}

/** Organisation, RACI, MR and communication log (MGT-REQ-020..024); data is created locally only. */
async function organisationAndCommunication(approver: Browser, controller: Browser): Promise<void> {
  const hr = new Browser("admin@qms-demo.example");
  await hr.signIn();
  expect((await hr.get("/organisation")).includes("Add or change a position"), "HR/Admin opens the organisation");
  const badApproval = await approver.submit("/organisation", (f) => f.html.includes("Organisation and responsibilities approved"), { reason: "smoke", password: "wrong-password" });
  expect(badApproval.includes("password was not accepted"), "organisation approval refused without a valid signature");
  expect((await controller.get("/communications")).includes("New entry"), "communication log opens for its keeper");
  if (!LOCAL) return;
  const orgPage = await hr.get("/organisation");
  const approverId = /<input type="checkbox" name="holderIds" value="([0-9a-f-]{36})"\/>(?:\s|<!-- -->)*Aarti Approver/.exec(orgPage)?.[1] as string;
  expect((await hr.submit("/organisation", (f) => f.html.includes('name="reportsTo"'), { key: "md", title: "Managing Director" })).includes("saved"), "HR/Admin added the top position");
  expect((await hr.submit("/organisation", (f) => f.html.includes('name="reportsTo"'), { key: "qa_head", title: "Head QA/QC", department: "QA", reportsTo: "md", holderIds: approverId, roleKeys: "qa_head" })).includes("saved"), "HR/Admin added Head QA/QC reporting to the MD");
  expect((await hr.submit("/organisation", (f) => f.html.includes('name="name"') && !f.html.includes('name="reportsTo"'), { key: "change_control", name: "Change control" })).includes("saved"), "HR/Admin added a process");
  expect((await hr.submit("/organisation", (f) => f.html.includes('name="processKey"'), { processKey: "change_control", letter_qa_head: "A", letter_md: "I" })).includes("RACI saved"), "HR/Admin set the RACI letters");
  const page = (await hr.get("/organisation")).replace(/<!-- -->/g, "");
  expect(page.includes("Head QA/QC") && /<td data-label="Head QA\/QC">A<\/td>/.test(page), "org chart and RACI matrix show the entries");
  expect((await approver.submit("/organisation", (f) => f.html.includes("Organisation and responsibilities approved"), { reason: "Initial approval", password: passwordOf("approver@qms-demo.example") })).includes("Organisation version 1 approved"), "QA Head approved the organisation (signed)");
  expect((await approver.submit("/organisation", (f) => f.html.includes('name="startDate"'), { userId: approverId, startDate: "2026-01-01", password: passwordOf("approver@qms-demo.example") })).includes("appointed"), "top management appointed the Management Representative (signed)");
  const entry = await controller.submit("/communications", (f) => f.html.includes('name="summary"'), { occurredOn: "2027-01-10", kind: "meeting", subject: "Monthly OLT (smoke)", summary: "Objectives reviewed." });
  expect(entry.includes("Entry recorded"), "communication entry recorded");
  const log = await controller.get("/communications");
  const id = /href="\/communications\?correct=([0-9a-f-]{36})#record"/.exec(log)?.[1] as string;
  const fixed = await controller.submit(`/communications?correct=${id}`, (f) => f.html.includes('name="correctionReason"'), { kind: "meeting", summary: "Objectives reviewed; QO-02 off target.", correctionReason: "Minutes incomplete" });
  expect(fixed.includes("Correction recorded"), "entry corrected by a new entry with a reason");
}

/** Supplier quality (SUP-REQ-002..007); suppliers are created locally only. */
async function supplierQuality(scm: Browser, qa: Browser, evaluator: Browser): Promise<void> {
  expect((await scm.get("/suppliers")).includes("Register a supplier"), "Purchase/SCM opens the suppliers with the register form");
  expect(!(await evaluator.get("/suppliers")).includes("Register a supplier"), "others see the vendor list without the register form");
  if (!LOCAL) return;
  const registered = await scm.submit("/suppliers", (f) => f.html.includes('name="erpCode"'), { name: "Steri Services (smoke)", erpCode: `V-SMOKE-${Date.now()}`, classCode: "A", classRationale: "Sterilizes finished product" });
  const page = registered.split("?")[0] as string;
  expect(/^\/suppliers\/[0-9a-f-]{36}$/.test(page), "SCM registered a class A supplier");
  expect((await scm.submit(page, (f) => f.html.includes('name="scopeKey"'), { scopeKey: "eto_sterilization" })).includes("Approval requested"), "SCM requested approval for EtO sterilization");
  const approve = (from: Browser) => from.submit(page, (f) => f.fields.action === "approve", { password: passwordOf("approver@qms-demo.example") });
  expect((await approve(qa)).includes("No effective quality agreement"), "approval blocked without an effective quality agreement");
  expect((await scm.submit(page, (f) => f.html.includes('name="reference"'), { title: "EtO quality agreement", reference: "QAG-SMOKE-01", scopeKeys: "eto_sterilization" })).includes("Agreement drafted"), "SCM drafted the quality agreement");
  expect((await qa.submit(page, (f) => f.fields.mode === "effective", { effectiveDate: "2026-12-01", password: passwordOf("approver@qms-demo.example") })).includes("Agreement effective"), "QA made the agreement effective (signed)");
  expect((await approve(qa)).includes("Approved."), "QA approved the supplier for EtO sterilization (signed)");
  const evaluated = await evaluator.submit(page, (f) => f.html.includes('name="period"'), {
    period: "FY 2026-27", score_quality: "90", score_timeliness: "80", score_financial_terms: "70", score_certifications: "100", score_goodwill: "90", outcome: "acceptable", password: passwordOf("checker@qms-demo.example"),
  });
  expect(evaluated.includes("Evaluation signed"), "evaluator signed a weighted evaluation");
  const avl = (await scm.get("/suppliers")).replace(/<!-- -->/g, "");
  expect(/Steri Services \(smoke\)[\s\S]*?Approved[\s\S]*?Effective · review 2027-12-01[\s\S]*?FY 2026-27: 89%/.test(avl), "vendor list shows approval, agreement review and evaluation score");
}

/** Nonconformance and CAPA (QEV-REQ-002..009); records are created locally only. */
async function nonconformanceAndCapa(author: Browser, qa: Browser, owner: Browser, head: Browser): Promise<void> {
  expect((await author.get("/quality")).includes("Raise a nonconformance"), "any user can open NCR & CAPA and raise an NCR");
  if (!LOCAL) return;
  const pw = (email: string) => passwordOf(email);
  const raised = await author.submit("/quality", (f) => f.html.includes('name="product"'), {
    description: "Seal width below specification (smoke)", stage: "in_process", product: "Pouch 100x200", lotRef: "L-SMOKE", quantity: "500 pcs", department: "Production", severityCode: "MAJOR",
  });
  const nc = raised.split("?")[0] as string;
  expect(/^\/quality\/nc\/[0-9a-f-]{36}$/.test(nc) && /RGI-NCR-\d+/.test(raised), "author raised a major NCR");
  expect((await qa.submit(nc, (f) => f.fields.action === "evaluate", { investigationNeeded: "yes", password: "wrong-password" })).includes("password was not accepted"), "evaluation refused with a wrong password");
  expect((await qa.submit(nc, (f) => f.fields.action === "evaluate", { investigationNeeded: "yes", password: pw("checker@qms-demo.example") })).includes("Evaluation signed"), "QA evaluated the NCR (signed)");
  expect((await qa.submit(nc, (f) => f.fields.action === "disposition", { disposition: "rework", regulatoryConfirmed: "no", password: pw("checker@qms-demo.example") })).includes("approved procedure"), "rework refused without the approved procedure");
  expect((await qa.submit(nc, (f) => f.fields.action === "disposition", { disposition: "rework", regulatoryConfirmed: "no", reworkProcedure: "RGI-SOP-PRD-010", password: pw("checker@qms-demo.example") })).includes("Disposition signed"), "QA dispositioned rework (signed)");
  expect((await qa.submit(nc, (f) => f.fields.action === "close", { password: pw("checker@qms-demo.example") })).includes("needs a CAPA"), "closure blocked until the mandatory CAPA exists");
  const reviewerId = /<option value="([0-9a-f-]{36})">Ravi Reviewer</.exec(await qa.get(nc))?.[1] as string;
  const capaRaised = await qa.submit(nc, (f) => f.fields.ncId !== undefined && f.html.includes('name="problem"'), { kind: "corrective", ownerUserId: reviewerId, problem: "Seal width below specification on line 2" });
  const capa = capaRaised.split("?")[0] as string;
  expect(/^\/quality\/capa\/[0-9a-f-]{36}$/.test(capa), "QA raised a CAPA from the NCR, owned by the reviewer");
  expect((await qa.submit(nc, (f) => f.fields.action === "close", { password: pw("checker@qms-demo.example") })).includes("re-verification"), "closure blocked until the rework is re-verified");
  expect((await qa.submit(nc, (f) => f.html.includes('name="passed"'), { result: "Peel test 2.1 N/15 mm", passed: "yes" })).includes("Re-verification recorded"), "QA recorded the rework re-verification");
  expect((await qa.submit(nc, (f) => f.fields.action === "close", { password: pw("checker@qms-demo.example") })).includes("Nonconformance closed"), "QA closed the NCR (signed)");
  expect((await owner.submit(capa, (f) => f.fields.action === "submit_plan", {})).includes("root-cause analysis first"), "plan refused without a root cause");
  expect((await owner.submit(capa, (f) => f.html.includes('name="rootCause"'), { method: "5_why", rootCause: "Sealing jaw wear not monitored" })).includes("Root cause saved"), "owner recorded the root cause");
  expect((await owner.submit(capa, (f) => f.html.includes('name="dueDate"'), { description: "Add weekly jaw wear check", ownerUserId: reviewerId, dueDate: "2027-01-31" })).includes("Action added"), "owner planned an action");
  expect((await owner.submit(capa, (f) => f.fields.action === "submit_plan", {})).includes("Plan submitted"), "owner submitted the plan");
  expect((await qa.submit(capa, (f) => f.fields.action === "approve_plan", { password: pw("checker@qms-demo.example") })).includes("Plan approved"), "QA approved the plan (signed)");
  const actionId = /name="actionId" value="([0-9a-f-]{36})"/.exec(await owner.get(capa))?.[1] as string;
  expect((await owner.submit(capa, (f) => f.fields.actionId === actionId, { evidence: "Check added to PM schedule" })).includes("Action completed"), "owner completed the action with evidence");
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  expect((await owner.submit(capa, (f) => f.fields.action === "complete", { checkDue: yesterday })).includes("effectiveness check scheduled"), "implementation complete; effectiveness check scheduled");
  expect((await qa.submit(capa, (f) => f.fields.action === "effective", { note: "No seal rejects for 3 months", password: pw("checker@qms-demo.example") })).includes("Effectiveness confirmed"), "QA confirmed effectiveness (signed)");
  expect((await qa.get(capa)).includes("Close CAPA") === false, "QA cannot close the CAPA");
  expect((await head.submit(capa, (f) => f.fields.action === "close", { password: pw("approver@qms-demo.example") })).includes("CAPA closed"), "QA Head closed the CAPA (signed)");
}

/** Internal audit (QEV-REQ-010..015); audits are created locally only. */
async function internalAudit(head: Browser, auditor: Browser): Promise<void> {
  expect((await head.get("/quality/audits")).includes("Plan an audit"), "QA Head opens the audit programme");
  if (!LOCAL) return;
  const page = await head.get("/quality/audits");
  const reviewerId = /<option value="([0-9a-f-]{36})">Ravi Reviewer</.exec(page)?.[1] as string;
  const authorId = new RegExp(`name="auditeeIds" value="([0-9a-f-]{36})"/>(?:\\s|<!-- -->)*${regexEscape(AUTHOR_NAME)}`).exec(page)?.[1] as string;
  const fields = { title: "Document control (smoke)", kind: "planned", plannedDate: "2026-12-15", scope: "SOP lifecycle", clauses: "4.2.4", auditorUserId: reviewerId, auditeeDepartment: "QA" };
  expect((await head.submit("/quality/audits", (f) => f.html.includes('name="scope"'), { ...fields, auditeeIds: reviewerId })).includes("cannot be an auditee"), "an auditor cannot audit their own work");
  const planned = await head.submit("/quality/audits", (f) => f.html.includes('name="scope"'), { ...fields, auditeeIds: authorId });
  const audit = planned.split("?")[0] as string;
  expect(/^\/quality\/audit\/[0-9a-f-]{36}$/.test(audit) && /RGI-IA-\d+/.test(planned), "QA Head planned an audit");
  expect((await auditor.submit(audit, (f) => f.fields.action === "start", { password: passwordOf("reviewer@qms-demo.example") })).includes("independence declared"), "auditor started the audit with a signed independence declaration");
  expect((await auditor.submit(audit, (f) => f.html.includes('name="question"'), { question: "Are obsolete SOPs withdrawn from points of use?", reference: "4.2.4" })).includes("Question added"), "auditor added a checklist question");
  const itemId = /name="itemId" value="([0-9a-f-]{36})"/.exec(await auditor.get(audit))?.[1] as string;
  expect((await auditor.submit(audit, (f) => f.fields.itemId === itemId, { result: "minor_nc", evidence: "Rev 00 copy found at line 2" })).includes("Answer recorded"), "auditor answered the question with evidence");
  expect((await auditor.submit(audit, (f) => f.html.includes('name="grade"'), { grade: "minor_nc", description: "Obsolete SOP copy at line 2 (smoke)" })).includes("Finding recorded"), "auditor recorded a minor NC");
  const reported = await auditor.submit(audit, (f) => f.fields.action === "report", { summary: "One minor NC on obsolete copies.", password: passwordOf("reviewer@qms-demo.example") });
  expect(reported.includes("Audit report issued") && /CAPAs raised: RGI-CAPA-\d+/.test(reported), "signed report raised a CAPA for the NC");
  expect((await head.submit(audit, (f) => f.fields.action === "close", { password: passwordOf("approver@qms-demo.example") })).includes("not closed yet"), "audit closure waits for its CAPA");
}

/** Complaints and regulatory reporting (CUS-REQ-002..007); records are created locally only. */
async function complaintsAndReporting(service: Browser, qa: Browser, ra: Browser): Promise<void> {
  expect((await service.get("/complaints")).includes("Log a complaint"), "customer service opens complaints with the log form");
  if (!LOCAL) return;
  const logged = await service.submit("/complaints", (f) => f.html.includes('name="customer"'), {
    channel: "email", customer: "City Hospital (smoke)", product: "Sterilization pouch 100x200", lotRef: "L2612", description: "Seal opened during transport", occurredOn: "2026-11-20", awareOn: "2026-11-25",
  });
  const page = logged.split("?")[0] as string;
  expect(/^\/complaints\/[0-9a-f-]{36}$/.test(page) && /RGI-CMP-\d+/.test(logged), "customer service logged a complaint");
  expect((await qa.submit(page, (f) => f.fields.action === "investigate", { investigated: "yes", rcaMethod: "5_why", password: passwordOf("checker@qms-demo.example") })).includes("root-cause"), "investigation refused without a root cause");
  expect((await qa.submit(page, (f) => f.fields.action === "investigate", { investigated: "yes", rcaMethod: "5_why", rootCause: "Seal temperature drift", password: passwordOf("checker@qms-demo.example") })).includes("Investigation signed"), "QA signed the investigation");
  const decided = await ra.submit(page, (f) => f.html.includes('name="rationale"'), { q_harm: "yes", q_recurrence: "yes", reportable: "yes", reportTypes: "demo_serious", rationale: "Possible non-sterile use", password: passwordOf("approver@qms-demo.example") });
  expect(/Reports created: RGI-VIG-\d+/.test(decided), "regulatory affairs decided reportable (signed); report created");
  expect((await qa.submit(page, (f) => f.fields.action === "close", { password: passwordOf("checker@qms-demo.example") })).includes("not submitted yet"), "closure blocked until the report is submitted");
  const reportPath = /href="(\/complaints\/reports\/[0-9a-f-]{36})"/.exec(await qa.get(page))?.[1] as string;
  expect((await ra.get(reportPath)).replace(/<!-- -->/g, "").includes("due 2026-12-10"), "report due 15 days after awareness");
  expect((await ra.submit(reportPath, (f) => f.fields.action === "submit", { submittedOn: "2026-12-05", authorityRef: "DEMO-123", proof: "Portal receipt", password: passwordOf("approver@qms-demo.example") })).includes("Report submitted"), "regulatory affairs submitted the report (signed)");
  expect((await qa.submit(page, (f) => f.html.includes('name="respondedOn"'), { respondedOn: "2026-12-07", summary: "Replacement sent" })).includes("Response recorded"), "QA recorded the customer response");
  expect((await qa.submit(page, (f) => f.fields.action === "close", { password: passwordOf("checker@qms-demo.example") })).includes("Complaint closed"), "QA closed the complaint (signed)");
}

/** Advisory notice / recall (CUS-REQ-010..014); notices are created locally only. */
async function advisoryNotice(qa: Browser, head: Browser): Promise<void> {
  expect((await qa.get("/notices")).includes("Raise a notice"), "QA opens advisory notices with the raise form");
  if (!LOCAL) return;
  const raised = await qa.submit("/notices", (f) => f.html.includes('name="customerAction"'), {
    kind: "recall", products: "Sterilization pouch 100x200", lots: "L2612", reason: "Seal failure (smoke)", customerAction: "Quarantine and return affected pouches",
  });
  const page = raised.split("?")[0] as string;
  expect(/^\/notices\/[0-9a-f-]{36}$/.test(page) && /RGI-AN-\d+/.test(raised), "QA raised a recall");
  const pw = passwordOf("approver@qms-demo.example");
  expect((await head.submit(page, (f) => f.fields.action === "approve", { password: pw })).includes("at least one recipient"), "approval refused without a distribution list");
  expect((await qa.submit(page, (f) => f.html.includes('name="customer"'), { customer: "City Hospital", contact: "cssd@city.example", quantity: "200" })).includes("Recipient added"), "QA added a recipient");
  expect((await head.submit(page, (f) => f.fields.action === "approve", { password: pw })).includes("Notice approved"), "QA Head approved the recall (signed)");
  expect((await head.submit(page, (f) => f.fields.action === "issue", { issuedOn: "2026-12-01", password: pw })).includes("Notice issued"), "QA Head issued the recall (signed)");
  expect((await qa.submit(page, (f) => f.html.includes('name="authority"'), { authority: "Competent authority (demo)", notifiedOn: "2026-12-01", reference: "FSCA-1" })).includes("Authority notification recorded"), "QA recorded the authority notification");
  expect((await head.submit(page, (f) => f.fields.action === "close", { effectiveness: "x", password: pw })).includes("neither acknowledged"), "closure blocked until every recipient is answered");
  expect((await qa.submit(page, (f) => f.fields.recipientId !== undefined, { acknowledgedOn: "2026-12-03", response: "200 quarantined" })).includes("Recorded"), "QA recorded the customer's acknowledgement");
  expect((await head.submit(page, (f) => f.fields.action === "close", { effectiveness: "All stock traced and returned", password: pw })).includes("Notice closed"), "QA Head closed the recall (signed)");
}

/** Management review (MGT-REQ-030..035); reviews are created locally only. */
async function managementReview(mr: Browser, chair: Browser): Promise<void> {
  expect((await mr.get("/reviews")).includes("Plan a review"), "Management Representative opens management review");
  if (!LOCAL) return;
  const chairId = /<option value="([0-9a-f-]{36})">Aarti Approver</.exec(await mr.get("/reviews"))?.[1] as string;
  const planned = await mr.submit("/reviews", (f) => f.html.includes('name="periodFrom"'), { title: "Annual MRM (smoke)", plannedDate: "2026-12-20", periodFrom: "2026-01-01", periodTo: "2026-12-31", chairUserId: chairId });
  const page = planned.split("?")[0] as string;
  expect(/^\/reviews\/[0-9a-f-]{36}$/.test(page) && /RGI-MRM-\d+/.test(planned), "Management Representative planned a review");
  expect((await mr.submit(page, (f) => f.html.includes("Compile from all modules"), {})).includes("compiled"), "review pack compiled from all modules");
  const compiled = (await mr.get(page)).replace(/<!-- -->/g, "");
  expect(compiled.includes("Complaints:") && compiled.includes("Internal audits:") && compiled.includes("CAPA:"), "pack shows complaint, audit and CAPA inputs");
  expect((await chair.submit(page, (f) => f.fields.action === "hold", { minutes: "x", password: passwordOf("approver@qms-demo.example") })).includes("Inputs without data or a note"), "minutes refused while inputs lack data or a note");
  const missing = /Without data or a note: ([a-l, ]+)</.exec(compiled)?.[1]?.split(", ") ?? [];
  for (const clause of missing) await mr.submit(page, (f) => f.fields.clause === clause && f.html.includes('name="notes"'), { notes: "Reviewed — nothing to report" });
  console.log(`  ok  notes added to ${missing.length} input(s) without data`);
  expect((await mr.submit(page, (f) => f.html.includes('name="decision"'), { clause: "d", decision: "Add a second QC inspector" })).includes("Decision recorded"), "decision recorded (output d)");
  expect((await chair.submit(page, (f) => f.fields.action === "hold", { minutes: "All inputs reviewed; one resource decision.", password: passwordOf("approver@qms-demo.example") })).includes("Minutes approved"), "chair approved the minutes (signed)");
  expect((await mr.submit(page, (f) => f.fields.action === "close", {})).includes("Review closed"), "review closed");
}

/** Profile (KER-REQ-103): rename, password checks; locally also a real password change and back. */
async function profile(user: Browser, email: string): Promise<void> {
  expect((await user.get("/profile")).includes("My roles"), "user opens their profile");
  const mismatch = await user.submit("/profile", (f) => f.html.includes('name="newPassword"'), { currentPassword: passwordOf(email), newPassword: "a-long-new-password-1", confirmPassword: "different-password-2" });
  expect(mismatch.includes("do not match"), "password change refused when the repeat differs");
  const wrong = await user.submit("/profile", (f) => f.html.includes('name="newPassword"'), { currentPassword: "wrong-password", newPassword: "a-long-new-password-1", confirmPassword: "a-long-new-password-1" });
  expect(wrong.includes("error="), "password change refused with a wrong current password");
  if (!LOCAL) return;
  const tag = /<input[^>]*name="displayName"[^>]*>/.exec(await user.get("/profile"))?.[0] ?? "";
  const name = /value="([^"]*)"/.exec(tag)?.[1] as string;
  expect((await user.submit("/profile", (f) => f.html.includes('name="displayName"'), { displayName: `${name} (smoke)` })).includes("Name updated"), "user renamed themselves");
  expect((await user.get("/profile")).includes(`${name} (smoke)`), "new name shown");
  await user.submit("/profile", (f) => f.html.includes('name="displayName"'), { displayName: name });
  const temp = "smoke-temporary-password-123";
  expect((await user.submit("/profile", (f) => f.html.includes('name="newPassword"'), { currentPassword: passwordOf(email), newPassword: temp, confirmPassword: temp })).includes("Password changed"), "user changed their password");
  await user.signIn(temp); // the old session token was replaced by the change
  expect((await user.submit("/profile", (f) => f.html.includes('name="newPassword"'), { currentPassword: temp, newPassword: passwordOf(email), confirmPassword: passwordOf(email) })).includes("Password changed"), "password changed back (signed in with the new one)");
}

/** Equipment and calibration (EQP-REQ-002..007); equipment is created locally only. */
async function equipmentAndCalibration(engineer: Browser, metrology: Browser, qa: Browser): Promise<void> {
  expect((await engineer.get("/equipment")).includes("Register equipment"), "engineering opens the equipment register");
  if (!LOCAL) return;
  const metrologyId = /<option value="([0-9a-f-]{36})">Chetan Checker</.exec(await engineer.get("/equipment"))?.[1] as string;
  const registered = await engineer.submit("/equipment", (f) => f.html.includes('name="accuracy"'), {
    name: "Seal strength tester (smoke)", kind: "measuring", location: "QC lab", responsibleUserId: metrologyId, range: "0–50 N", accuracy: "±0.5 N", calibrationMonths: "12", calibrationDue: "2027-01-31",
  });
  const page = registered.split("?")[0] as string;
  expect(/^\/equipment\/[0-9a-f-]{36}$/.test(page) && /RGI-EQ-\d+/.test(registered), "engineering registered a measuring instrument");
  const calibrate = (asFoundOk: string, cert: string) =>
    metrology.submit(page, (f) => f.html.includes('name="certificateRef"'), { performedOn: "2026-12-01", provider: "Universal Calibration", certificateRef: cert, asFoundOk, asLeft: "Within ±0.3 N", password: passwordOf("checker@qms-demo.example") });
  expect((await calibrate("yes", "UC/2026/1")).includes("Next due 2027-12-01"), "metrology signed a calibration; next due set");
  expect((await calibrate("no", "UC/2026/2")).includes("out of service"), "out-of-tolerance calibration takes the instrument out of service");
  expect((await engineer.submit(page, (f) => f.fields.action === "return", { password: passwordOf("reviewer@qms-demo.example") })).includes("impact assessment"), "return to service blocked until QA assesses the impact");
  expect((await qa.submit(page, (f) => f.html.includes('name="conclusion"'), { periodFrom: "2026-01-01", periodTo: "2026-12-01", affected: "Lots tested since the last calibration", conclusion: "Retained samples retested: all pass", password: passwordOf("approver@qms-demo.example") })).includes("Impact assessment signed"), "QA signed the impact assessment (validity of previous results)");
  expect((await engineer.submit(page, (f) => f.fields.action === "return", { password: passwordOf("reviewer@qms-demo.example") })).includes("Returned to service"), "engineering returned the instrument to service (signed)");
}

/** Environment monitoring (EQP-REQ-010..015); readings are recorded locally only. */
async function environment(monitor: Browser, qa: Browser): Promise<void> {
  expect((await monitor.get("/environment")).includes("Cleanroom 1"), "monitoring team opens the cleanroom monitoring");
  if (!LOCAL) return;
  const ok = await monitor.submit("/environment", (f) => f.html.includes('name="takenAt"'), { parameterKey: "cr1_temp", value: "21", takenAt: "2026-12-01T09:00" });
  expect(ok.includes("within limits"), "reading within limits recorded");
  const ex = await monitor.submit("/environment", (f) => f.html.includes('name="takenAt"'), { parameterKey: "cr1_dp", value: "8", takenAt: "2026-12-01T10:00" });
  const page = ex.split("?")[0] as string;
  expect(/^\/environment\/excursions\/[0-9a-f-]{36}$/.test(page) && ex.includes("Action limit exceeded"), "action-limit reading opened an excursion");
  expect((await qa.submit(page, (f) => f.html.includes('name="impact"'), { impact: "Line idle", affectedBatches: "None", actions: "Door seal fixed", password: passwordOf("approver@qms-demo.example") })).includes("number of the NCR"), "action-limit disposition refused without an NCR number");
  expect((await qa.submit(page, (f) => f.html.includes('name="impact"'), { impact: "Line idle", affectedBatches: "None", actions: "Door seal fixed", ncrRef: "RGI-NCR-099", password: passwordOf("approver@qms-demo.example") })).includes("Disposition signed"), "QA Head signed the excursion disposition");
  const refused = await monitor.submit("/environment", (f) => f.html.includes('name="person"'), { person: "Visitor (smoke)", "q:Gowned per gowning SOP": "yes", "q:No illness or open wounds": "no", "q:No jewellery or cosmetics": "yes" });
  expect(refused.includes("Entry refused"), "entry refused when a checklist answer is no");
  expect((await monitor.get("/environment/trend?parameter=cr1_dp&from=2026-12-01&to=2026-12-01")).replace(/<!-- -->/g, "").includes("1 beyond a limit"), "trend shows the excursion reading");
}

/** Validation (VAL-REQ-002..006); items are registered locally only. */
async function validation(engineer: Browser, qa: Browser): Promise<void> {
  expect((await engineer.get("/validation")).includes("Register a process or software"), "validation team opens the validation register");
  if (!LOCAL) return;
  const ownerId = /<option value="([0-9a-f-]{36})">Ravi Reviewer</.exec(await engineer.get("/validation"))?.[1] as string;
  const registered = await engineer.submit("/validation", (f) => f.html.includes('name="softwareVersion"'), {
    kind: "software", name: "Label printing software (smoke)", description: "Prints lot and expiry on labels", ownerUserId: ownerId, intervalMonths: "24", softwareVersion: "5.0", intendedUse: "production", riskClass: "high",
  });
  const page = registered.split("?")[0] as string;
  expect(/^\/validation\/[0-9a-f-]{36}$/.test(page) && /RGI-VP-\d+/.test(registered), "validation team registered software");
  const pw = passwordOf("approver@qms-demo.example");
  expect((await qa.submit(page, (f) => f.fields.action === "approve", { password: pw })).includes("Stages without a passing record"), "approval refused before the required stages pass");
  for (const stage of ["risk_assessment", "software_test"]) {
    const r = await engineer.submit(page, (f) => f.html.includes('name="protocolRef"'), { stage, protocolRef: `VP-${stage}`, reportRef: `VR-${stage}`, performedOn: "2026-12-01", passed: "yes", summary: "Pass", password: passwordOf("reviewer@qms-demo.example") });
    if (!r.includes("Stage recorded")) throw new Error(`FAILED: stage ${stage}: ${r}`);
  }
  console.log("  ok  risk assessment and software test recorded (signed)");
  expect((await qa.submit(page, (f) => f.fields.action === "approve", { password: pw })).includes("Validation approved"), "QA approved the validation (signed)");
  expect((await engineer.submit(page, (f) => f.fields.action === "version", { version: "5.1", reason: "Vendor patch" })).includes("Version recorded"), "new software version recorded");
  expect((await engineer.get(page)).replace(/<!-- -->/g, "").includes("Revalidation required"), "new version requires revalidation");
}

/** Production (OPS-REQ-002..008); batches are created locally only. Uses the instrument the equipment smoke registered. */
async function production(operator: Browser, qa: Browser, engineer: Browser): Promise<string | null> {
  expect((await operator.get("/production")).includes("Open a batch"), "production opens the batch register");
  if (!LOCAL) return null;
  const instrument = /(RGI-EQ-\d+)<\/a><\/td><td[^>]*>Seal strength tester \(smoke\)/.exec(await engineer.get("/equipment"))?.[1] as string;
  const opened = await operator.submit("/production", (f) => f.html.includes('name="plannedQuantity"'), { productCode: "POUCH-100X200", plannedQuantity: "5000", unit: "pcs" });
  const page = opened.split("?")[0] as string;
  expect(/^\/production\/[0-9a-f-]{36}$/.test(page) && /RGI-LOT-\d+/.test(opened), "production opened a batch (lot in quarantine)");
  const pw = passwordOf("author@qms-demo.example");
  expect((await operator.submit(page, (f) => f.fields.stepKey === "sealing", { "v:Seal temperature": "170", "v:Dwell time": "1.2", equipment: "RGI-EQ-999", password: pw })).includes("not in the equipment register"), "step refused with unregistered equipment");
  expect((await operator.submit(page, (f) => f.fields.stepKey === "sealing", { "v:Seal temperature": "178", "v:Dwell time": "1.2", equipment: instrument, password: pw })).includes("out of range"), "sealing recorded; out-of-range temperature flagged");
  expect((await operator.submit(page, (f) => f.fields.stepKey === "seal_strength", { "v:Seal strength": "2.1", equipment: instrument, password: pw })).includes("Step recorded"), "seal strength check recorded (signed)");
  expect((await operator.submit(page, (f) => f.html.includes('name="materialLot"'), { materialLot: "FILM-77", item: "Medical film", quantity: "120", unit: "kg" })).includes("Material recorded"), "material lot recorded");
  expect((await operator.submit(page, (f) => f.fields.action === "complete", { producedQuantity: "4900", rejectedQuantity: "100" })).includes("Batch completed"), "batch completed");
  const qpw = passwordOf("approver@qms-demo.example");
  expect((await qa.submit(page, (f) => f.fields.action === "release", { password: qpw })).includes("deviation(s) not resolved"), "release blocked by an open deviation");
  expect((await qa.submit(page, (f) => f.fields.deviationId !== undefined, { decision: "Retained samples tested: pass", ncrRef: "RGI-NCR-777" })).includes("Deviation resolved"), "QA resolved the deviation with an NCR number");
  expect((await qa.submit(page, (f) => f.fields.action === "release", { password: qpw })).includes("Batch released"), "QA released the batch (signed)");
  expect((await operator.submit(page, (f) => f.html.includes('name="customer"'), { customer: "City Hospital", quantity: "3000", shippedOn: "2026-12-05" })).includes("Dispatch recorded"), "dispatch recorded");
  expect((await operator.get(page)).replace(/<!-- -->/g, "").includes("City Hospital"), "consignee listed for traceability");
  return /RGI-LOT-\d+/.exec(opened)?.[0] ?? null;
}

/** Design control (DDV-REQ-002..012); projects are created locally only. */
async function design(manager: Browser, reviewer: Browser, approver: Browser): Promise<void> {
  expect((await approver.get("/design")).includes("Design &amp; development"), "design control opens the project register");
  if (!LOCAL) return;
  const idOf = (page: string, re: RegExp) => re.exec(page)?.[1] as string;
  const managerId = idOf(await manager.get("/design"), /<option value="([0-9a-f-]{36})"[^>]*>[^<]*Author/);
  const created = await manager.submit("/design", (f) => f.html.includes('name="intendedUse"'), { name: "Pouch 150x300 (smoke)", intendedUse: "Sterile barrier", managerUserId: managerId, stages: "Concept\nDesign freeze *", responsibilities: "PM", resources: "Lab" });
  const page = created.split("?")[0] as string;
  expect(/^\/design\/[0-9a-f-]{36}$/.test(page) && /RGI-DP-\d+/.test(created), "design project created");
  const mpw = passwordOf("author@qms-demo.example");
  const rpw = passwordOf("checker@qms-demo.example");
  const apw = passwordOf("approver@qms-demo.example");
  await manager.submit(page, (f) => f.html.includes('name="requirement"'), { ref: "IN-1", kind: "standard", requirement: "Seal strength per ISO 11607-1", source: "ISO 11607-1" });
  expect((await approver.submit(page, (f) => f.fields.kind === "input" && f.fields.id !== undefined, { password: apw })).includes("input approved"), "input approved (signed)");
  const inputId = idOf(await manager.get(page), /name="covers" value="([0-9a-f-]{36})"/);
  expect((await manager.submit(page, (f) => f.html.includes('name="acceptanceCriteria"'), { ref: "OUT-1", description: "Spec", documentRef: "SPEC-1", acceptanceCriteria: ">= 1.5 N", covers: inputId })).includes("Output recorded"), "output recorded");
  expect((await approver.submit(page, (f) => f.fields.kind === "output" && f.fields.id !== undefined, { password: apw })).includes("output approved"), "output approved (signed)");
  expect((await approver.submit(page, (f) => f.fields.action === "approve_plan", { password: apw })).includes("Plan approved"), "plan approved; development started");
  const blocked = await approver.submit(page, (f) => f.fields.action === "complete", { password: apw });
  expect(blocked.includes("without a passing verification") && blocked.includes("no passing design validation"), "completion blocked until the design file is whole");
  const participant = idOf(await reviewer.get(page), /name="participants" value="([0-9a-f-]{36})"/);
  expect((await reviewer.submit(page, (f) => f.fields.kind === "review", { stage: "Design freeze", decision: "proceed", participants: participant, findings: "Design frozen", password: rpw })).includes("Recorded"), "design review signed");
  expect((await reviewer.submit(page, (f) => f.fields.kind === "verification", { inputId, method: "Peel test", criteria: ">= 1.5 N", sampleRationale: "n=30, three lots", protocolRef: "VP-1", reportRef: "VR-1", performedOn: "2026-12-01", passed: "yes", summary: "pass", password: rpw })).includes("Recorded"), "verification signed");
  expect((await reviewer.submit(page, (f) => f.fields.kind === "validation", { representativeProduct: "First lot", rationale: "Worst case", reportRef: "VAL-1", performedOn: "2026-12-01", passed: "yes", summary: "fit for use", password: rpw })).includes("Recorded"), "validation signed");
  expect((await manager.submit(page, (f) => f.fields.kind === "transfer", { item: "Work instruction issued", passed: "yes", notes: "ok", password: mpw })).includes("Recorded"), "transfer item signed");
  expect((await approver.submit(page, (f) => f.fields.action === "complete", { password: apw })).includes("Design project completed"), "design project completed");
  expect((await manager.submit(page, (f) => f.html.includes('name="significance"'), { description: "Thicker film", significance: "Barrier", effectDelivered: "None", effectRisk: "Reviewed", needsVerification: "yes", needsValidation: "no" })).includes("proposed"), "design change proposed after completion");
}

/** Lot links (QEV-REQ-016, CUS-REQ-011): an NCR holds the lot; a recall notice fills its list from traceability. */
async function lotLinks(author: Browser, qa: Browser, lot: string | null): Promise<void> {
  if (!LOCAL || lot === null) return;
  const ncr = await author.submit("/quality", (f) => f.html.includes('name="product"'), { description: "Seal opened in the field (smoke)", stage: "post_delivery", product: "Pouch 100x200", lotRef: lot, severityCode: "MINOR" });
  const ncrPage = ncr.split("?")[0] as string;
  expect((await author.get(ncrPage)).replace(/<!-- -->/g, "").includes("lot released, on hold"), "the NCR put its released lot on hold");
  const batchPath = /href="(\/production\/[0-9a-f-]{36})"/.exec(await author.get("/production"))?.[1] as string;
  expect((await author.get(batchPath)).replace(/<!-- -->/g, "").includes("(on hold)"), "the batch page shows the lot on hold");
  const notice = await qa.submit("/notices", (f) => f.html.includes('name="customerAction"'), { kind: "recall", products: "Pouch 100x200", lots: lot, reason: "Seal failure (smoke)", customerAction: "Quarantine" });
  const noticePage = notice.split("?")[0] as string;
  expect((await qa.submit(noticePage, (f) => f.html.includes("Fill from traceability"), {})).includes("customer(s) added from traceability"), "the recall notice was filled from traceability");
  expect((await qa.get(noticePage)).replace(/<!-- -->/g, "").includes("City Hospital"), "the customer that received the lot is on the distribution list");
}

async function main(): Promise<void> {
  const author = new Browser("author@qms-demo.example");
  const checker = new Browser("checker@qms-demo.example");
  const approver = new Browser("approver@qms-demo.example");
  const pw = { author: passwordOf("author@qms-demo.example"), checker: passwordOf("checker@qms-demo.example"), approver: passwordOf("approver@qms-demo.example") };
  await Promise.all([author.signIn(), checker.signIn(), approver.signIn()]);
  AUTHOR_NAME = /<input[^>]*name="displayName"[^>]*value="([^"]*)"/.exec(await author.get("/profile"))?.[1] ?? /value="([^"]*)"[^>]*name="displayName"/.exec(await author.get("/profile"))?.[1] ?? AUTHOR_NAME;
  console.log("signed in: author, checker, approver");

  const dashboard = await author.get("/");
  expect(dashboard.includes("My tasks"), "dashboard shows My tasks");
  const created = await author.submit("/documents", (f) => f.html.includes('name="title"'), {
    typeCode: "SOP",
    title: "Vendor Evaluation, Monitoring and Improvement (smoke)",
    department: "SCM",
  });
  const page = created.split("?")[0] as string;
  expect(/^\/documents\/[0-9a-f-]{36}$/.test(page) && created.includes("Created RGI-SOP-SCM-"), `author created ${/RGI-SOP-SCM-\d+/.exec(created)?.[0]}`);

  const early = await author.submit(page, (f) => f.fields.action === "submit", { password: pw.author });
  expect(early.includes("Required sections are missing"), "submit refused while sections are missing");

  for (const [key, value] of Object.entries(SECTIONS)) {
    const r = await author.submit(page, (f) => f.fields.sectionKey === key, { value });
    expect(r.includes(`Saved section ${key}`), `saved section ${key}`);
  }
  for (const key of NOT_APPLICABLE) {
    const r = await author.submit(page, (f) => f.fields.sectionKey === key, { notApplicable: "on" });
    expect(r.includes(`Saved section ${key}`), `marked ${key} not applicable`);
  }

  // Distribution (DOC-REQ-051): the reviewer is on the list and is told when the revision becomes effective.
  const docPage = await author.get(page);
  const reviewerId = /name="userIds" value="([0-9a-f-]{36})"[^>]*\/>(?:\s|<!-- -->)*Ravi Reviewer/.exec(docPage)?.[1] as string;
  const listSaved = await author.submit(page, (f) => f.html.includes('name="userIds"'), { userIds: reviewerId });
  expect(listSaved.includes("Distribution list saved"), "author set the distribution list");
  const badPassword = await author.submit(page, (f) => f.fields.action === "submit", { password: "wrong-password" });
  expect(badPassword.includes("password was not accepted"), "submit refused with a wrong password");
  expect((await author.submit(page, (f) => f.fields.action === "submit", { password: pw.author })).includes("status is now in_review"), "author submitted (Prepared)");

  // Notifications: the checker is asked to check, sees the bell badge, and opening the notification marks it read.
  const docNo = /RGI-SOP-SCM-\d+/.exec(created)?.[0] as string;
  const checkerInbox = await checker.get("/notifications");
  const request = new RegExp(`href="/notifications/([0-9a-f-]{36})"[\\s\\S]{0,400}?Approval request: please check ${docNo} Rev 00`).exec(checkerInbox);
  expect(request !== null, "checker notified: approval request to check");
  expect(/class="bell-badge">\d+/.test(checkerInbox), "bell shows unread notifications");
  const opened = await fetch(`${BASE}/notifications/${request?.[1]}`, { headers: { cookie: checker.cookieHeader }, redirect: "manual" });
  expect((opened.headers.get("location") ?? "").endsWith(page), "opening the notification goes to the document");
  const after = await checker.get("/notifications");
  expect(!new RegExp(`class="unread"><a href="/notifications/${request?.[1]}"`).test(after), "opened notification is marked read");
  expect(!(await author.get("/notifications")).includes(`please check ${docNo}`), "the author is not asked to check their own SOP");

  const authorChecks = await author.submit(page, (f) => f.fields.action === "check", { password: pw.author });
  expect(authorChecks.includes("do not have permission"), "author cannot check");
  expect((await checker.submit(page, (f) => f.fields.action === "check", { password: pw.checker })).includes("status is now pending_approval"), "checker checked");
  expect((await approver.submit(page, (f) => f.fields.action === "approve", { password: pw.approver })).includes("status is now effective"), "approver approved; effective today");

  const checkerDashboard = await checker.get("/");
  expect(!checkerDashboard.includes(page), "approved document no longer in the checker's tasks");
  const final = await approver.get(page);
  expect(final.includes("Approved for issue") && final.includes("Checked — reviewed for adequacy") && final.includes("Prepared"), "three e-signatures shown");
  expect(final.includes("New issuance"), "revision history generated");
  // Forms (DOC-REQ-003): a form under the SOP takes the SOP's number + F01.
  const formCreated = await author.submit("/documents", (f) => f.html.includes('name="parentDocumentId"'), {
    typeCode: "FORM",
    title: "Vendor evaluation report (smoke)",
    parentDocumentId: (new RegExp(`<option value="([0-9a-f-]{36})">${docNo} `).exec((await author.get("/documents")).replace(/<!-- -->/g, "")) ?? [])[1] as string,
  });
  expect(new RegExp(`Created ${docNo}-F\\d{2}`).test(formCreated), "form numbered from its parent SOP");
  // Controlled form templates (DOC-REQ-071): the draft form gets its field schema.
  const formPage = formCreated.split("?")[0] as string;
  const badFields = await author.submit(formPage, (f) => f.html.includes('name="fields"'), { fields: "Bad Key | Vendor | text" });
  expect(badFields.includes("error=") && badFields.includes("Please check"), "invalid form field refused");
  const savedFields = await author.submit(formPage, (f) => f.html.includes('name="fields"'), { fields: "vendor_name | Vendor name | text | required\nrating | Rating | select | required | A; B; C" });
  expect(savedFields.includes("Saved 2 form fields"), "author saved the form's field schema");
  expect((await author.get(formPage)).includes("vendor_name"), "form page lists its controlled fields");
  // File-based documents (DOC-REQ-013): a Quality Manual draft accepts a PDF upload.
  const qmCreated = await author.submit("/documents", (f) => f.html.includes('name="parentDocumentId"'), { typeCode: "QM", title: "Quality Manual (smoke)", parentDocumentId: "" });
  const qmPage = qmCreated.split("?")[0] as string;
  const pdfBlob = new Blob([new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF")], { type: "application/pdf" });
  expect((await author.submit(qmPage, (f) => f.html.includes('name="file"'), { file: pdfBlob })).includes("Attached"), "file-based draft accepts a PDF");
  // External documents register (DOC-REQ-070).
  const registerReader = new Browser("controller@qms-demo.example");
  await registerReader.signIn();
  expect((await registerReader.get("/documents/external")).includes("ISO 11607-1"), "external documents register lists ISO 11607-1");

  // Import (DOC-REQ-016, 096, 097): Word into a draft; a legacy SOP checked, then imported with accepted issues.
  const importDraft = await author.submit("/documents", (f) => f.html.includes('name="parentDocumentId"'), { typeCode: "SOP", title: "Word import (smoke)", department: "QA", parentDocumentId: "" });
  const filled = await author.submit(importDraft.split("?")[0] as string, (f) => f.html.includes('name="docx"'), { docx: sopDocx("IGNORED-1") });
  expect(filled.includes("Filled 12 sections from Word"), "Word SOP filled the draft's sections");
  const legacyNo = `SMK-SOP-QA-${String(Date.now()).slice(-6)}`;
  const importer = new Browser("controller@qms-demo.example");
  await importer.signIn();
  const checked = await importer.submit("/admin/import", (f) => f.html.includes('name="accepted"'), { docx: sopDocx(legacyNo), typeCode: "SOP", intent: "check" });
  expect(checked.includes("no_signed_copy") && checked.includes(legacyNo), "legacy import check lists the issues");
  const codes = [...checked.matchAll(/^(\w+)(?: \(must be fixed\))?:/gm)].map((m) => m[1] as string);
  const imported = await importer.submit("/admin/import", (f) => f.html.includes('name="accepted"'), {
    docx: sopDocx(legacyNo),
    typeCode: "SOP",
    intent: "import",
    accepted: codes.map((c) => `${c}: smoke test`).join("\n"),
    reason: "Smoke test migration",
    password: passwordOf("controller@qms-demo.example"),
  });
  expect(imported.includes(`Imported ${legacyNo} Rev 00 as effective`), "legacy SOP imported as effective by a signed record");

  // Search (DOC-REQ-091): the effective SOP is found by its procedure text.
  const found = await checker.get(`/documents?q=${encodeURIComponent("\"three supplies\"")}`);
  expect(found.includes(docNo) && found.includes("<mark>three</mark>"), "search finds the effective SOP by its text");
  const reviewerBrowser = new Browser("reviewer@qms-demo.example");
  await reviewerBrowser.signIn();
  expect((await reviewerBrowser.get("/notifications")).includes(`New effective revision: ${docNo} Rev 00`), "distribution list notified of the effective revision");

  // PDF (DOC-REQ-060..062): the approved copy is stored once and handed out stamped.
  const pdfOf = async (b: Browser, path: string) => {
    const res = await fetch(`${BASE}${path}/pdf`, { headers: { cookie: b.cookieHeader } });
    return { status: res.status, type: res.headers.get("content-type") ?? "", name: res.headers.get("content-disposition") ?? "", bytes: new Uint8Array(await res.arrayBuffer()) };
  };
  const approvedPdf = await pdfOf(approver, page);
  const isPdf = (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 5)) === "%PDF-";
  expect(approvedPdf.status === 200 && approvedPdf.type === "application/pdf" && isPdf(approvedPdf.bytes), "approved SOP opens as PDF");
  expect(approvedPdf.name.includes(`${docNo} Rev 00.pdf`), "PDF is named after the document and revision");
  expect((await approver.get(page)).includes("Approved PDF stored"), "the approved PDF is stored with its SHA-256");

  // Training (PEO): approval assigned training to everyone; the trainer writes the assessment.
  const trainer = new Browser("trainer@qms-demo.example");
  await trainer.signIn();
  const bank = [
    "TF | Gowning starts with removing jewellery. | true | 2",
    "TF | Shoe covers are put on first. | false | 2",
    "FILL | Hands are washed and ____ before gowning. | dried | 2",
  ].join("\n");
  expect((await trainer.submit(page, (f) => f.html.includes('name="questions"'), { questions: bank })).includes("Saved 3 assessment questions"), "trainer saved the question bank");
  const myTraining = await author.get("/training");
  // Pick this run's document (on a shared demo the author may have other training too).
  const docNumber = /RGI-SOP-SCM-\d+/.exec(created)?.[0] as string;
  const assignment = new RegExp(`${docNumber}[\\s\\S]*?href="/training/([0-9a-f-]{36})"`).exec(myTraining)?.[1];
  expect(assignment !== undefined, "training assigned to the author on approval");
  const assessmentPage = await author.get(`/training/${assignment}`);
  expect(!assessmentPage.includes("dried") && !assessmentPage.includes("| true |"), "answer key not shown to the trainee");
  const ids = [...assessmentPage.matchAll(/name="q_([0-9a-f-]{36})"/g)].map((m) => m[1] as string).filter((v, i, a) => a.indexOf(v) === i);
  expect(ids.length === 3, "assessment shows 3 questions");
  const isAssessment = (f: Form) => f.fields.assignmentId === assignment;
  const answer = (correct: boolean) => ({
    [`q_${ids[0]}`]: correct ? "true" : "false",
    [`q_${ids[1]}`]: "false",
    [`q_${ids[2]}`]: correct ? " Dried " : "wet",
    password: pw.author,
  });
  const failed = await author.submit(`/training/${assignment}`, isAssessment, answer(false));
  expect(failed.includes("not passed"), "first attempt graded: not passed (2/6)");
  const passedAttempt = await author.submit(`/training/${assignment}`, isAssessment, answer(true));
  expect(passedAttempt.includes("passed") && !passedAttempt.includes("not passed"), "second attempt passed (6/6)");
  const queue = await trainer.get("/training");
  expect(queue.includes(AUTHOR_NAME), "passed training waits for the trainer's verification");
  const verified = await trainer.submit("/training", (f) => f.fields.assignmentId === assignment, { password: passwordOf("trainer@qms-demo.example") });
  expect(verified.includes("Training verified"), "trainer verified the training (signed)");
  const record = await author.get(page);
  expect(record.includes("Trained") && record.includes("Tara Trainer"), "training record on the document shows trained + verifier");

  const reviewer = new Browser("reviewer@qms-demo.example");
  await reviewer.signIn();
  const isReview = (f: Form) => "outcome" in f.fields || f.html.includes('name="outcome"');
  const noComment = await reviewer.submit(page, isReview, { outcome: "revision_needed", comment: "", password: passwordOf("reviewer@qms-demo.example") });
  expect(noComment.includes("what needs to change"), "review 'revision required' refused without a comment");
  const reviewed = await reviewer.submit(page, isReview, { outcome: "no_change", password: passwordOf("reviewer@qms-demo.example") });
  expect(reviewed.includes("Periodic review recorded") && !reviewed.startsWith(page), "periodic review (no change) opened a new revision draft");
  const draft = await author.get(reviewed.split("?")[0] as string);
  expect(draft.includes("No change, periodic revision"), "draft carries the reason 'No change, periodic revision'");
  // Access (DOC-REQ-050, 092, 095): drafts are closed to people outside the workflow; controllers reassign owners.
  expect((await reviewer.get(reviewed.split("?")[0] as string)).includes("not effective yet"), "draft is closed to people outside its approval workflow");
  const controller = new Browser("controller@qms-demo.example");
  await controller.signIn();
  const ownerPage = await controller.get(page);
  const newOwner = /<option value="([0-9a-f-]{36})">Chetan Checker<\/option>/.exec(ownerPage)?.[1] as string;
  const reassigned = await controller.submit(page, (f) => f.html.includes('name="newOwnerUserId"'), { newOwnerUserId: newOwner, reason: "Handover (smoke)" });
  expect(reassigned.includes("Owner reassigned"), "document controller reassigned the owner");
  expect((await controller.get("/admin/document-access")).includes("Roles with document permissions"), "document controller opens document access");
  expect((await author.get("/admin/document-access")).includes("Only document controllers"), "others are refused document access settings");
  // Audit trail (DOC-REQ-093) and QMS scope (DOC-REQ-072): readable by the controller; no scope is changed here.
  const auditPage = (await controller.get(`${page}/audit`)).replace(/<!-- -->/g, "");
  expect(auditPage.includes("Audit trail") && auditPage.includes("doc.document.created") && auditPage.includes("kernel.esign.signed"), "audit trail of the document shows creation and signatures");
  const csv = await fetch(`${BASE}${page}/audit/csv`, { headers: { cookie: controller.cookieHeader } });
  expect(csv.status === 200 && (await csv.text()).startsWith("seq,occurred_at_utc,actor,action"), "audit trail exports as CSV");
  const badScope = await controller.submit("/admin/scope", (f) => f.html.includes('name="statement"'), { statement: "Smoke scope", reason: "smoke", password: "wrong-password" });
  expect(badScope.includes("password was not accepted"), "QMS scope refused without a valid signature");
  // Retention (DOC-REQ-080): rules need the controller's signature; no rule is changed here.
  const retentionPage = await controller.get("/admin/retention");
  expect(retentionPage.includes("Rules per document type") && retentionPage.includes("Old revisions"), "document controller opens retention");
  const badRule = await controller.submit("/admin/retention", (f) => f.html.includes('name="periodYears"'), { typeCode: "SOP", periodYears: "5", anchor: "superseded", reason: "smoke", password: "wrong-password" });
  expect(badRule.includes("password was not accepted"), "retention rule refused without a valid signature");
  // Compare (DOC-REQ-025): the "no change" revision differs from Rev 00 in no section.
  const comparePage = (await author.get(`${reviewed.split("?")[0]}/compare?with=${page.split("/").pop()}`)).replace(/<!-- -->/g, "");
  expect(comparePage.includes("Compare revisions") && comparePage.includes("0 sections changed"), "compare shows Rev 00 → Rev 01 with no changed section");
  const draftPdf = await pdfOf(author, reviewed.split("?")[0] as string);
  expect(draftPdf.status === 200 && isPdf(draftPdf.bytes), "draft revision opens as a (draft-marked) PDF");
  // Administration: only the admin manages users; locally, an invitation is followed through to a first sign-in.
  expect((await author.get("/admin/users")).includes("Only administrators can manage users."), "non-admin is refused the user administration");
  const adminUser = new Browser("admin@qms-demo.example");
  await adminUser.signIn();
  expect((await adminUser.get("/admin/users")).includes("Create a user"), "admin opens user administration with the create-user form");
  if (LOCAL) {
    const invitee = `new.checker.${Date.now()}@qms-demo.example`;
    const invited = await adminUser.submit("/admin/users", (f) => f.html.includes("Send invitation"), { name: "Neha Checker", email: invitee, roleKeys: "checker" });
    expect(invited.includes(`Invitation sent to ${invitee}`), "admin invited a user with the Checker role");
    const mail = existsSync(OUTBOX) ? readFileSync(OUTBOX, "utf8").split("\n").filter((l) => l.includes(invitee)).at(-1) : undefined;
    const link = mail ? /(https?:\/\/\S+\/api\/auth\/reset-password\/[^\s"\\]+)/.exec(mail)?.[1] : undefined;
    expect(link !== undefined, "invitation e-mail contains a set-password link");
    const landing = await fetch(link as string, { redirect: "manual" });
    const resetPage = new URL(landing.headers.get("location") as string, BASE);
    expect(resetPage.pathname === "/reset-password" && resetPage.searchParams.has("token"), "link opens the choose-password page");
    const visitor = new Browser(invitee);
    const saved = await visitor.submit(`${resetPage.pathname}${resetPage.search}`, (f) => "token" in f.fields, { password: "neha chooses this one", confirm: "neha chooses this one" });
    expect(saved.includes("Password saved"), "invitee chose a password");
    const signIn = await fetch(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE },
      body: JSON.stringify({ email: invitee, password: "neha chooses this one" }),
    });
    expect(signIn.status === 200, "invited user signs in with the new password");
  }
  await changeControl(author, checker, reviewerBrowser, approver);
  const mr = new Browser("controller@qms-demo.example");
  await mr.signIn();
  await policyAndObjectives(author, approver, mr);
  await organisationAndCommunication(approver, mr);
  await supplierQuality(author, approver, checker);
  await nonconformanceAndCapa(author, checker, reviewerBrowser, approver);
  await internalAudit(approver, reviewerBrowser);
  await complaintsAndReporting(author, checker, approver);
  await advisoryNotice(checker, approver);
  await managementReview(mr, approver);
  const profileUser = new Browser("trainer@qms-demo.example");
  await profileUser.signIn();
  await profile(profileUser, "trainer@qms-demo.example");
  await equipmentAndCalibration(reviewerBrowser, checker, approver);
  await environment(reviewerBrowser, approver);
  await validation(reviewerBrowser, approver);
  const lot = await production(author, approver, reviewerBrowser);
  await lotLinks(author, checker, lot);
  await design(author, checker, approver);
  // In-app help (read-only): the index and every topic open and have text.
  expect((await author.get("/help")).includes("Help and documentation"), "the help index opens");
  for (const slug of ["getting-started", "roles-and-permissions", "documents", "production", "design", "glossary"]) {
    const page = await author.get(`/help/${slug}`);
    expect(page.includes('class="help-text"') && page.length > 20_000, `help topic ${slug} opens with its text`);
  }
  if (failures.length > 0) throw new Error(`FAILED: ${failures.length} check(s): ${failures.join(" | ")}`);
  console.log("\nSmoke test passed.");
}

await main();

export {};
