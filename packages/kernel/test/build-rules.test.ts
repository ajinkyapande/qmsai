import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import vitestConfig from "../vitest.config";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

function workspacePackageJsons(): string[] {
  const files = [join(repoRoot, "package.json")];
  for (const parent of ["packages", "packages/plugins"]) {
    for (const entry of readdirSync(join(repoRoot, parent), { withFileTypes: true })) {
      const file = join(repoRoot, parent, entry.name, "package.json");
      if (entry.isDirectory() && existsSync(file)) files.push(file);
    }
  }
  return files;
}

describe('@req("KER-REQ-001") reproducible builds', () => {
  it("pins every dependency to an exact version (workspace links excepted)", () => {
    const loose: string[] = [];
    for (const file of workspacePackageJsons()) {
      const pkg = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string> | undefined>;
      for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
        for (const [name, range] of Object.entries(pkg[field] ?? {})) {
          if (!/^\d+\.\d+\.\d+$/.test(range) && !range.startsWith("workspace:")) loose.push(`${file}: ${name}@${range}`);
        }
      }
    }
    expect(loose).toEqual([]);
  });

  it("has a committed lockfile and a pinned package manager", () => {
    expect(existsSync(join(repoRoot, "pnpm-lock.yaml"))).toBe(true);
    const root = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as { packageManager: string };
    expect(root.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
  });
});

describe('@req("KER-REQ-002") coverage gate', () => {
  it("requires 100% lines, branches, functions and statements", () => {
    expect(vitestConfig.test?.coverage).toMatchObject({
      provider: "v8",
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    });
  });
});
