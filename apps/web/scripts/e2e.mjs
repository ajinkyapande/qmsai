#!/usr/bin/env node
// `pnpm --filter @qms/web e2e [-- <playwright args>]`: reseed the local demo, restart the dev server, then run the
// browser tests. The tests need the freshly seeded users and data, so they never run against a database in use.
import { spawnSync } from "node:child_process";

const root = new URL("../../..", import.meta.url).pathname;
const reset = spawnSync("node", ["scripts/local-reset.mjs", "--no-smoke"], { cwd: root, stdio: "inherit" });
if (reset.status !== 0) process.exit(reset.status ?? 1);
const run = spawnSync("npx", ["playwright", "test", "-c", "e2e/playwright.config.ts", ...process.argv.slice(2)], { cwd: `${root}apps/web`, stdio: "inherit" });
process.exit(run.status ?? 1);
