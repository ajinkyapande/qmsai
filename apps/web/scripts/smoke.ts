/**
 * End-to-end smoke test of the PROTOTYPE UI against a running dev server (pnpm dev) with seeded demo data.
 * Drives the real forms like a browser without JavaScript: create an SOP, fill sections, then
 * submit (author) -> check (checker) -> approve (approver), and checks the refusals in between.
 * Usage: pnpm --filter @qms/web smoke   (BASE_URL defaults to http://localhost:3000)
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASSWORD = "demo-password-1";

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
  constructor(private readonly who: string) {}

  async signIn(): Promise<void> {
    const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE },
      body: JSON.stringify({ email: this.who, password: PASSWORD }),
    });
    if (res.status !== 200) throw new Error(`sign-in of ${this.who} failed: ${res.status}`);
    this.cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  }

  async get(path: string): Promise<string> {
    const res = await fetch(`${BASE}${path}`, { headers: { cookie: this.cookie } });
    if (res.status !== 200) throw new Error(`GET ${path}: ${res.status}`);
    return res.text();
  }

  /** Submits a form found on `path` by a predicate; returns the redirect target. */
  async submit(path: string, pick: (f: Form) => boolean, values: Record<string, string>): Promise<string> {
    const form = forms(await this.get(path)).find(pick);
    if (!form) throw new Error(`form not found on ${path}`);
    const body = new FormData();
    for (const [k, v] of Object.entries({ ...form.fields, ...values })) body.append(k, v);
    const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { cookie: this.cookie, Origin: BASE }, body, redirect: "manual" });
    const location = res.headers.get("location");
    if (!location) throw new Error(`POST ${path} did not redirect (status ${res.status})`);
    return decodeURIComponent(location);
  }
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(`FAILED: ${message}`);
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

async function main(): Promise<void> {
  const author = new Browser("author@demo.local");
  const checker = new Browser("checker@demo.local");
  const approver = new Browser("approver@demo.local");
  await Promise.all([author.signIn(), checker.signIn(), approver.signIn()]);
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

  const early = await author.submit(page, (f) => f.fields.action === "submit", { password: PASSWORD });
  expect(early.includes("refused (incomplete)"), "submit refused while sections are missing");

  for (const [key, value] of Object.entries(SECTIONS)) {
    const r = await author.submit(page, (f) => f.fields.sectionKey === key, { value });
    expect(r.includes(`Saved section ${key}`), `saved section ${key}`);
  }
  for (const key of NOT_APPLICABLE) {
    const r = await author.submit(page, (f) => f.fields.sectionKey === key, { notApplicable: "on" });
    expect(r.includes(`Saved section ${key}`), `marked ${key} not applicable`);
  }

  const badPassword = await author.submit(page, (f) => f.fields.action === "submit", { password: "wrong-password" });
  expect(badPassword.includes("signature_rejected"), "submit refused with a wrong password");
  expect((await author.submit(page, (f) => f.fields.action === "submit", { password: PASSWORD })).includes("status is now in_review"), "author submitted (Prepared)");

  const authorChecks = await author.submit(page, (f) => f.fields.action === "check", { password: PASSWORD });
  expect(authorChecks.includes("permission_denied"), "author cannot check");
  expect((await checker.submit(page, (f) => f.fields.action === "check", { password: PASSWORD })).includes("status is now pending_approval"), "checker checked");
  expect((await approver.submit(page, (f) => f.fields.action === "approve", { password: PASSWORD })).includes("status is now effective"), "approver approved; effective today");

  const checkerDashboard = await checker.get("/");
  expect(!checkerDashboard.includes(page), "approved document no longer in the checker's tasks");
  const final = await approver.get(page);
  expect(final.includes("Approved for issue") && final.includes("Checked — reviewed for adequacy") && final.includes("Prepared"), "three e-signatures shown");
  expect(final.includes("New issuance"), "revision history generated");
  console.log("\nSmoke test passed.");
}

await main();

export {};
