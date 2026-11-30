import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkInstalledPlugins, definePluginManifest, type PluginManifestInput } from "../src/plugins/manifest";

function migrationsDir(files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "qms-plugin-"));
  mkdirSync(dir, { recursive: true });
  for (const f of files) writeFileSync(join(dir, f), "SELECT 1;");
  return dir;
}

const doc = (overrides: Partial<PluginManifestInput> = {}): PluginManifestInput => ({
  id: "doc",
  name: "Document & Records Control",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [{ plugin: "peo", range: "^0.1.0" }],
  isoClauses: ["4.2.3", "4.2.4", "4.2.5"],
  permissions: [{ key: "doc.revision.approve", description: "Approve document revisions" }],
  recordTypes: [{ key: "doc.revision", regulated: true }],
  workflows: ["doc.revision"],
  events: { publishes: ["doc.revision.effective"], subscribes: ["peo.training.completed"] },
  gates: { provides: [], consumes: ["doc.revision.make_effective"] },
  migrationsDir: migrationsDir(["doc_0001_documents.sql"]),
  ...overrides,
});

describe('@req("KER-REQ-200") manifests are validated', () => {
  it("accepts a valid manifest and returns it", () => {
    const m = definePluginManifest(doc());
    expect(m).toMatchObject({ id: "doc", version: "0.1.0" });
  });

  it("rejects bad ids, versions, ranges and ISO clause references", () => {
    for (const [change, error] of [
      [{ id: "Doc" }, /id/],
      [{ version: "1.0" }, /version/],
      [{ kernelApi: "latest" }, /kernelApi/],
      [{ isoClauses: ["clause four"] }, /isoClauses/],
      [{ dependsOn: [{ plugin: "kernel", range: "x" }] }, /range/],
    ] as const) {
      expect(() => definePluginManifest(doc(change as Partial<PluginManifestInput>))).toThrow(error);
    }
  });
});

describe('@req("KER-REQ-201") plugins stay in their own namespace', () => {
  it("rejects permissions, record types, workflows and published events of another namespace", () => {
    const cases: [Partial<PluginManifestInput>, RegExp][] = [
      [{ permissions: [{ key: "sup.lot.release", description: "x" }] }, /permission "sup.lot.release"/],
      [{ recordTypes: [{ key: "qev.capa", regulated: true }] }, /record type "qev.capa"/],
      [{ workflows: ["qev.capa"] }, /workflow "qev.capa"/],
      [{ events: { publishes: ["sup.lot.released"], subscribes: [] } }, /event "sup.lot.released"/],
    ];
    for (const [change, error] of cases) expect(() => definePluginManifest(doc(change))).toThrow(error);
  });
});

describe('@req("KER-REQ-202") the installed set is consistent', () => {
  const peo = (): PluginManifestInput => ({
    ...doc(),
    id: "peo",
    name: "Training",
    optionalDependsOn: [],
    dependsOn: [],
    permissions: [],
    recordTypes: [],
    workflows: [],
    events: { publishes: [], subscribes: [] },
    gates: { provides: [], consumes: [] },
    migrationsDir: migrationsDir(["peo_0001_training.sql", "README.md"]),
  });

  it("accepts a consistent set", () => {
    const withDependency = doc({ dependsOn: [{ plugin: "peo", range: "^0.1.0" }] });
    expect(() => checkInstalledPlugins([definePluginManifest(withDependency), definePluginManifest(peo())])).not.toThrow();
  });

  it("rejects duplicate ids, missing hard dependencies and badly named migrations", () => {
    expect(() => checkInstalledPlugins([definePluginManifest(doc()), definePluginManifest(doc())])).toThrow(/duplicate plugin "doc"/);
    expect(() =>
      checkInstalledPlugins([definePluginManifest(doc({ dependsOn: [{ plugin: "peo", range: "^0.1.0" }] }))]),
    ).toThrow(/"doc" depends on "peo", which is not installed/);
    expect(() =>
      checkInstalledPlugins([definePluginManifest(doc({ migrationsDir: migrationsDir(["0001_documents.sql"]) }))]),
    ).toThrow(/migration "0001_documents.sql" of plugin "doc" must start with "doc_"/);
  });
});
