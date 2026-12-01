#!/usr/bin/env node
// `pnpm uncovered packages/plugins/doc`: runs that package's tests with JSON coverage and prints every uncovered
// statement, function and branch as file:line plus the source line. Removes the coverage folder afterwards.
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: pnpm uncovered <package dir>, e.g. packages/plugins/doc");
  process.exit(2);
}
const cwd = path.resolve(dir);
const run = spawnSync("npx", ["vitest", "run", "--coverage", "--coverage.reporter=json"], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const summary = `${run.stdout}${run.stderr}`.replace(/\x1b\[[0-9;]*m/g, "").split("\n").find((l) => /^\s+Tests\s/.test(l));
let report;
try {
  report = JSON.parse(readFileSync(path.join(cwd, "coverage/coverage-final.json"), "utf8"));
} catch {
  console.error("no coverage report (did the tests run?)");
  process.exit(1);
}
const found = [];
for (const [file, v] of Object.entries(report)) {
  const src = readFileSync(file, "utf8").split("\n");
  const at = (line, what) => found.push(`${path.relative(process.cwd(), file)}:${line}  ${what}  | ${(src[line - 1] ?? "").trim().slice(0, 110)}`);
  for (const [k, c] of Object.entries(v.s)) if (c === 0) at(v.statementMap[k].start.line, "statement");
  for (const [k, c] of Object.entries(v.f)) if (c === 0) at(v.fnMap[k].loc.start.line, "function");
  for (const [k, counts] of Object.entries(v.b)) {
    counts.forEach((c, i) => {
      if (c !== 0) return;
      const loc = v.branchMap[k].locations[i]?.start?.line ?? v.branchMap[k].loc.start.line;
      at(loc, `branch ${v.branchMap[k].type} #${i}`);
    });
  }
}
rmSync(path.join(cwd, "coverage"), { recursive: true, force: true });
console.log(summary?.trim() ?? "tests did not report");
console.log(found.length === 0 ? "100% covered" : [...new Set(found)].join("\n"));
process.exit(found.length === 0 && run.status === 0 ? 0 : 1);
