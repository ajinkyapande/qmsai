#!/usr/bin/env node
// `pnpm verify`: the full gate (typecheck, lint, tests with 100% coverage) plus the RTM check, printed compactly.
// Exit 0 only when everything is green. Coverage folders are removed afterwards.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { globSync } from "node:fs";

const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const run = spawnSync("pnpm", ["check"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const out = strip(`${run.stdout}${run.stderr}`).split("\n");
const tests = out.filter((l) => /:test:\s+Tests\s+/.test(l)).map((l) => l.replace(/^@qms\/(\S+):test:\s+Tests\s+/, "$1: ").trim());
const problems = out.filter((l) => /error TS\d+|\berror\b.*@typescript-eslint|^\s+\d+:\d+\s+error|ERROR: Coverage|FAIL\s|AssertionError|Failed Tests/.test(l)).map((l) => l.trim());
const uncoveredFiles = out.filter((l) => /\.ts\s+\|/.test(l) && !/\|\s+100 \|\s+100 \|\s+100 \|\s+100 \|/.test(l) && !/index\.ts/.test(l)).map((l) => l.trim());
for (const dir of globSync("packages/**/coverage", { exclude: (p) => p.includes("node_modules") })) rmSync(dir, { recursive: true, force: true });
const rtm = spawnSync("node", ["scripts/rtm.mjs", "--check"], { encoding: "utf8" });

console.log(`tests   ${tests.join(" · ") || "none ran"}`);
if (problems.length > 0) console.log(`issues  \n  ${[...new Set(problems)].slice(0, 25).join("\n  ")}`);
if (uncoveredFiles.length > 0) console.log(`not 100% covered (run: pnpm uncovered <package dir>)\n  ${uncoveredFiles.join("\n  ")}`);
console.log(`rtm     ${rtm.status === 0 ? "up to date" : strip(rtm.stdout + rtm.stderr).trim()}`);
const ok = run.status === 0 && rtm.status === 0;
console.log(ok ? "VERIFY OK" : `VERIFY FAILED (check exit ${run.status}, rtm exit ${rtm.status})`);
process.exit(ok ? 0 : 1);
