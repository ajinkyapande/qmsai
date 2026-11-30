import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const fixtures = {
  "packages/plugins/zzfixa/src/helper.ts": `export const helper = 1;\n`,
  "packages/plugins/zzfixa/src/allowed.ts":
    `import { withTenant } from "@qms/kernel";\nimport { helper } from "./helper";\nimport { loadConfig } from "../../../kernel/src/config";\nexport const ok = [withTenant, helper, loadConfig];\n`,
  "packages/plugins/zzfixb/src/relative.ts": `import { helper } from "../../zzfixa/src/helper";\nexport const bad = helper;\n`,
  "packages/plugins/zzfixb/src/by-name.ts": `import { helper } from "@qms/zzfixa";\nexport const bad = helper;\n`,
  "packages/kernel/src/zzfix-relative.ts": `import { helper } from "../../plugins/zzfixa/src/helper";\nexport const bad = helper;\n`,
  "packages/kernel/src/zzfix-by-name.ts": `import { helper } from "@qms/zzfixa";\nexport const bad = helper;\n`,
};

let messages: Record<string, string[]> = {};

beforeAll(async () => {
  for (const [path, code] of Object.entries(fixtures)) {
    mkdirSync(dirname(join(repoRoot, path)), { recursive: true });
    writeFileSync(join(repoRoot, path), code);
  }
  try {
    const results = await new ESLint({ cwd: repoRoot }).lintFiles(Object.keys(fixtures));
    messages = Object.fromEntries(
      results.map((r) => [r.filePath.slice(repoRoot.length), r.messages.map((m) => m.ruleId ?? "")]),
    );
  } finally {
    for (const path of Object.keys(fixtures)) rmSync(join(repoRoot, path), { force: true });
    rmSync(join(repoRoot, "packages/plugins/zzfixa"), { recursive: true, force: true });
    rmSync(join(repoRoot, "packages/plugins/zzfixb"), { recursive: true, force: true });
  }
}, 60_000);

afterAll(() => {
  messages = {};
});

describe('@req("KER-REQ-003") import boundaries are enforced by lint', () => {
  it("allows a plugin to import the kernel and its own files", () => {
    expect(messages["packages/plugins/zzfixa/src/allowed.ts"]).toEqual([]);
  });

  it("rejects a plugin importing another plugin, by path or by package name", () => {
    expect(messages["packages/plugins/zzfixb/src/relative.ts"]).toEqual(["boundaries/dependencies"]);
    expect(messages["packages/plugins/zzfixb/src/by-name.ts"]).toEqual(["no-restricted-imports"]);
  });

  it("rejects the kernel importing a plugin, by path or by package name", () => {
    expect(messages["packages/kernel/src/zzfix-relative.ts"]).toEqual(["boundaries/dependencies"]);
    expect(messages["packages/kernel/src/zzfix-by-name.ts"]).toEqual(["no-restricted-imports"]);
  });
});
