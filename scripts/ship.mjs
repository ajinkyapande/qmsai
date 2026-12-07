#!/usr/bin/env node
// `pnpm ship staging|production`: upgrades that environment's database (apps/web/scripts/upgrade-remote.ts), deploys to
// its Vercel project and checks it. Staging gets the full smoke test (it holds demo data and is safe to change);
// production gets only the read-only environment check, and refuses to deploy a commit that is not already live on
// staging. Secrets are read from git-ignored files only.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const target = process.argv[2];
const CONFIG = {
  staging: { env: "apps/web/.env.staging.local", deployEnv: "../.env.staging-deploy.local", creds: "../.demo-credentials.staging.local", smoke: "full" },
  production: { env: "apps/web/.env.supabase.local", deployEnv: "../.env.deploy.local", creds: "../.demo-credentials.vercel.local", smoke: "check" },
};
const cfg = CONFIG[target];
if (!cfg) {
  console.error("usage: pnpm ship staging|production");
  process.exit(2);
}
const step = (name, ok, extra = "") => console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
const fail = (name, extra) => (step(name, false, extra), process.exit(1));
if (!existsSync(cfg.env)) fail("configuration", `${cfg.env} is missing (see docs/environments.md)`);

const env = { ...process.env };
for (const line of readFileSync(cfg.env, "utf8").split("\n")) {
  const m = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim());
  if (m) env[m[1]] = m[2];
}
const URL = env.APP_URL ?? "https://qms-demo-seven.vercel.app";
env.SEED_TARGET_URL = env.POSTGRES_URL_NON_POOLING;
env.DEPLOY_ENV_FILE = cfg.deployEnv;
env.CREDENTIALS_OUT = cfg.creds;
if (target === "staging") env.DEMO_USERS = "1"; // staging keeps the demo users the full smoke test signs in as

// Production only ever receives what staging has already run: the commit must be on the staging branch.
if (target === "production") {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
  spawnSync("git", ["fetch", "-q", "origin", "staging"]);
  const onStaging = spawnSync("git", ["merge-base", "--is-ancestor", head, "origin/staging"]).status === 0;
  if (!onStaging) fail("promotion rule", "this commit is not on the staging branch; ship it to staging first");
  step("promotion rule", true, "commit is already on staging");
}
const up = spawnSync("npx", ["tsx", "scripts/upgrade-remote.ts"], { cwd: "apps/web", env, encoding: "utf8" });
const lines = `${up.stdout}${up.stderr}`.split("\n").filter((l) => /^migrated|configured|created|defined|stored|up to date|Error/.test(l));
step("database upgrade", up.status === 0, lines.join(" | ").replace(/postgres(ql)?:\/\/\S+/g, "<url>"));
if (up.status !== 0) process.exit(1);
const dep = spawnSync("vercel", ["deploy", "--prod", "--yes"], { env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const ready = /Deployment (\S+) ready/.exec(`${dep.stdout}${dep.stderr}`)?.[1];
step("deploy", dep.status === 0 && ready !== undefined, ready ?? `${dep.stdout}${dep.stderr}`.trim().split("\n").slice(-3).join(" | "));
if (dep.status !== 0) process.exit(1);
const check =
  cfg.smoke === "full"
    ? spawnSync("pnpm", ["--filter", "@qms/web", "smoke"], { env: { ...env, BASE_URL: URL, SMOKE_CREDENTIALS: cfg.creds }, encoding: "utf8" })
    : spawnSync("npx", ["tsx", "scripts/smoke-env.ts"], { cwd: "apps/web", env: { ...env, BASE_URL: URL, SMOKE_CREDENTIALS: cfg.creds }, encoding: "utf8" });
const text = `${check.stdout}${check.stderr}`;
step(`${cfg.smoke === "full" ? "smoke test" : "environment check"} ${URL}`, check.status === 0, `${(text.match(/ {2}ok {2}/g) ?? []).length} checks${check.status === 0 ? "" : ` | ${text.split("\n").filter((l) => /FAILED|Error/.test(l)).slice(0, 3).join(" | ")}`}`);
process.exit(check.status === 0 ? 0 : 1);
