#!/usr/bin/env node
// `pnpm rtm`: generates docs/validation/RTM.md from the requirement tables in docs/requirements/*.md and the
// @req("…") tags in package tests (CLAUDE.md). `--check` fails when the file is out of date.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const reqDir = path.join(root, "docs/requirements");
const requirements = [];
for (const file of readdirSync(reqDir).filter((f) => f.endsWith(".md")).sort()) {
  for (const line of readFileSync(path.join(reqDir, file), "utf8").split("\n")) {
    const cols = line.split("|").map((c) => c.trim());
    if (!/^[A-Z]+-REQ-\d{3}$/.test(cols[1] ?? "")) continue;
    const priority = /^[MSL]$/.test(cols[cols.length - 2] ?? "") ? cols[cols.length - 2] : "";
    const text = (cols[2] ?? "").replace(/`/g, "").split(/(?<=[.;])\s/)[0].slice(0, 110);
    requirements.push({ id: cols[1], file, text, source: cols[3] ?? "", priority });
  }
}

const tests = new Map();
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "coverage") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\/test\/[^/]+\.test\.ts$/.test(p)) {
      for (const m of readFileSync(p, "utf8").matchAll(/@req\("([A-Z]+-REQ-\d{3})"\)/g)) {
        tests.set(m[1], new Set([...(tests.get(m[1]) ?? []), path.relative(root, p)]));
      }
    }
  }
};
walk(path.join(root, "packages"));

const tested = requirements.filter((r) => tests.has(r.id)).length;
const openMust = requirements.filter((r) => !tests.has(r.id) && r.priority === "M").map((r) => r.id);
const unknownTags = [...tests.keys()].filter((id) => !requirements.some((r) => r.id === id)).sort();
const lines = [
  "# Requirements Traceability Matrix",
  "",
  "**Generated** by `pnpm rtm` from `docs/requirements/*.md` and the `@req(…)` tags in package tests. Do not edit by hand.",
  "A requirement is *tested* when at least one test carries its tag; the tests pass when `pnpm verify` is green.",
  "",
  `Requirements: ${requirements.length} · tested: ${tested} · not yet built: ${requirements.length - tested}` +
    (openMust.length > 0 ? ` (of which must-have: ${openMust.join(", ")})` : ""),
  ...(unknownTags.length > 0 ? ["", `Tags without a requirement row: ${unknownTags.join(", ")}`] : []),
  "",
  "| Requirement | ISO / source | Priority | Test file(s) | Status |",
  "|---|---|---|---|---|",
  ...requirements.map((r) => {
    const files = [...(tests.get(r.id) ?? [])].sort();
    return `| ${r.id} ${r.text.replace(/\|/g, "/")} | ${r.source.replace(/\|/g, "/")} | ${r.priority} | ${files.join("<br>") || "—"} | ${files.length > 0 ? "Tested" : "Not yet built"} |`;
  }),
  "",
];
const out = path.join(root, "docs/validation/RTM.md");
const text = lines.join("\n");
if (process.argv.includes("--check")) {
  const current = readFileSync(out, "utf8");
  if (current !== text) {
    console.log("RTM is out of date: run pnpm rtm");
    process.exit(1);
  }
  process.exit(0);
}
writeFileSync(out, text);
console.log(`wrote docs/validation/RTM.md: ${requirements.length} requirements, ${tested} tested`);
