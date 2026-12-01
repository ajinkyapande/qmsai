#!/usr/bin/env node
// `pnpm ship:live`: upgrades the live database (apps/web/scripts/upgrade-remote.ts), deploys to Vercel production and
// runs the smoke test against the live URL with the live demo logins. Secrets are read from git-ignored files only.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const URL = "https://qms-demo-seven.vercel.app";
const step = (name, ok, extra = "") => console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
const env = { ...process.env };
for (const line of readFileSync("apps/web/.env.supabase.local", "utf8").split("\n")) {
  const m = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim());
  if (m) env[m[1]] = m[2];
}
env.SEED_TARGET_URL = env.POSTGRES_URL_NON_POOLING;
const up = spawnSync("npx", ["tsx", "scripts/upgrade-remote.ts"], { cwd: "apps/web", env, encoding: "utf8" });
const upLines = `${up.stdout}${up.stderr}`.split("\n").filter((l) => /^migrated|configured|created|defined|stored|up to date|Error/.test(l));
step("database upgrade", up.status === 0, upLines.join(" | ").replace(/postgres(ql)?:\/\/\S+/g, "<url>"));
if (up.status !== 0) process.exit(1);
const dep = spawnSync("vercel", ["deploy", "--prod", "--yes"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const ready = /Deployment (\S+) ready/.exec(`${dep.stdout}${dep.stderr}`)?.[1];
step("deploy", dep.status === 0 && ready !== undefined, ready ?? `${dep.stdout}${dep.stderr}`.trim().split("\n").slice(-3).join(" | "));
if (dep.status !== 0) process.exit(1);
const smoke = spawnSync("pnpm", ["--filter", "@qms/web", "smoke"], {
  env: { ...process.env, BASE_URL: URL, SMOKE_CREDENTIALS: "../.demo-credentials.vercel.local" },
  encoding: "utf8",
});
const text = `${smoke.stdout}${smoke.stderr}`;
step(`live smoke ${URL}`, smoke.status === 0, `${(text.match(/ {2}ok {2}/g) ?? []).length} checks${smoke.status === 0 ? "" : ` | ${text.split("\n").filter((l) => /FAILED|Error/.test(l)).slice(0, 3).join(" | ")}`}`);
process.exit(smoke.status === 0 ? 0 : 1);
