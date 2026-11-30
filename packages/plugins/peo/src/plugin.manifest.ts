import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** PEO plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). */
export const peoManifest = definePluginManifest({
  id: "peo",
  name: "Training & Competence",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [{ plugin: "doc", range: "^0.1.0" }],
  isoClauses: ["6.2"],
  permissions: [
    { key: "peo.admin", description: "Configure training settings and the training matrix" },
    { key: "peo.assessment.author", description: "Write question banks for revisions" },
    { key: "peo.training.verify", description: "Verify training as trainer" },
  ],
  recordTypes: [
    { key: "peo.assignment", regulated: true },
    { key: "peo.attempt", regulated: true },
  ],
  workflows: [],
  events: {
    publishes: ["peo.training.completed"],
    subscribes: ["doc.revision.approved", "doc.revision.effective", "doc.revision.superseded", "doc.revision.obsoleted"],
  },
  gates: { provides: ["doc.revision.make_effective"], consumes: [] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
