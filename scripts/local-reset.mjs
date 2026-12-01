#!/usr/bin/env node
// `pnpm local:reset [--no-smoke]`: fresh local demo — reseed qms_local, restart the dev server (log:
// apps/web/.dev.log.local), wait until it answers, then run the smoke test. Prints one line per step.
import { execSync, spawn, spawnSync } from "node:child_process";
import { openSync } from "node:fs";

const step = (name, ok, extra = "") => console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
const seed = spawnSync("pnpm", ["--filter", "@qms/web", "seed"], { encoding: "utf8" });
step("seed", seed.status === 0, seed.status === 0 ? "" : `${seed.stdout}${seed.stderr}`.trim().split("\n").slice(-3).join(" | "));
if (seed.status !== 0) process.exit(1);
try {
  execSync("lsof -ti tcp:3000 | xargs kill", { stdio: "ignore" });
} catch {
  // nothing was listening
}
const log = openSync("apps/web/.dev.log.local", "w");
spawn("pnpm", ["--filter", "@qms/web", "dev"], { detached: true, stdio: ["ignore", log, log] }).unref();
let up = false;
for (let i = 0; i < 90 && !up; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  up = await fetch("http://localhost:3000/login").then((r) => r.status === 200, () => false);
}
step("dev server http://localhost:3000", up, up ? "" : "see apps/web/.dev.log.local");
if (!up) process.exit(1);
if (process.argv.includes("--no-smoke")) process.exit(0);
const smoke = spawnSync("pnpm", ["--filter", "@qms/web", "smoke"], { encoding: "utf8" });
const text = `${smoke.stdout}${smoke.stderr}`;
step("smoke", smoke.status === 0, `${(text.match(/ {2}ok {2}/g) ?? []).length} checks${smoke.status === 0 ? "" : ` | ${text.split("\n").filter((l) => /FAILED|Error/.test(l)).slice(0, 3).join(" | ")}`}`);
process.exit(smoke.status === 0 ? 0 : 1);
