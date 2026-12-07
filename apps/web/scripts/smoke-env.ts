/**
 * Read-only check of a deployed company (any environment, any data): used after a deployment to production, where the
 * seven demo users and demo data of the full smoke test do not exist. It signs in as the administrator from the
 * credentials file and checks that every screen opens, the help is there, the Users page has its new controls, and
 * that refusals read in plain words. It creates and changes nothing.
 *   BASE_URL=https://... SMOKE_CREDENTIALS=../.demo-credentials.vercel.local npx tsx scripts/smoke-env.ts
 */
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const file = new URL(process.env.SMOKE_CREDENTIALS ?? "../.demo-credentials.vercel.local", import.meta.url);
const login = readFileSync(file, "utf8")
  .split("\n")
  .map((l) => /(\S*admin\S*@\S+)\s+(\S+)/.exec(l))
  .find((m): m is RegExpExecArray => m !== null);
if (!login) throw new Error("no administrator login in the credentials file");

let checks = 0;
const expect = (condition: boolean, message: string): void => {
  if (!condition) throw new Error(`FAILED: ${message}`);
  checks += 1;
  console.log(`  ok  ${message}`);
};

const anonymous = await fetch(`${BASE}/login`);
expect(anonymous.status === 200 && (await anonymous.text()).includes("Sign in"), "the sign-in page opens");
const guarded = await fetch(`${BASE}/documents`, { redirect: "manual" });
expect(guarded.status >= 300 && guarded.status < 400 && (guarded.headers.get("location") ?? "").includes("/login"), "a page that needs a login sends a visitor to sign in");

let cookie = "";
for (let attempt = 0; ; attempt++) {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ email: login[1], password: login[2] }) });
  if (res.status === 429 && attempt < 5) {
    await new Promise((r) => setTimeout(r, 5000));
    continue;
  }
  expect(res.status === 200, "the administrator signs in");
  cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  break;
}
const get = async (path: string) => {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie } });
  return { status: res.status, html: (await res.text()).replace(/<!-- -->/g, "") };
};

const SCREENS: [string, string][] = [
  ["/", "Good to see you"], ["/documents", "Documents"], ["/documents/external", "External documents"], ["/training", "Training"], ["/changes", "Change control"],
  ["/quality", "Nonconformance"], ["/quality/audits", "Internal audits"], ["/complaints", "Complaints"], ["/notices", "Advisory notices"], ["/suppliers", "Suppliers"],
  ["/equipment", "Equipment"], ["/environment", "Work environment"], ["/validation", "Validation"], ["/production", "Production"], ["/design", "Design"],
  ["/objectives", "Quality objectives"], ["/policy", "Quality policy"], ["/organisation", "Organisation"], ["/communications", "Internal communication"],
  ["/reviews", "Management review"], ["/notifications", "Notifications"], ["/profile", "My profile"], ["/admin/users", "Users"],
  ["/admin/document-access", "Document access"], ["/admin/retention", "Retention"], ["/admin/import", "Import existing documents"], ["/admin/scope", "QMS scope"],
];
for (const [path, heading] of SCREENS) {
  const r = await get(path);
  expect(r.status === 200 && r.html.includes(heading), `${path} opens`);
}
const users = await get("/admin/users");
expect(users.html.includes("Create a user") && users.html.includes("Select all roles") && users.html.includes('data-area="Documents"'), "the Users page has create-user and grouped roles with select all");
const help = await get("/help");
expect(help.html.includes("Help and documentation"), "the help index opens");
for (const slug of ["getting-started", "roles-and-permissions", "documents", "production", "design", "administration", "glossary"]) {
  const r = await get(`/help/${slug}`);
  expect(r.status === 200 && r.html.includes('class="help-text"') && r.html.length > 15_000, `help topic ${slug} opens with its text`);
}
const refusal = await get(`/documents?error=${encodeURIComponent("gate failed: mgt.change.closure")}`);
expect(!refusal.html.includes("gate failed") && refusal.html.includes("Complete or cancel every action"), "a refusal reads in plain words, with nothing internal");
console.log(`\nEnvironment check passed (${checks} checks, ${BASE}).`);
