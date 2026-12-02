import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** DDV plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Part 1: design projects (ISO 13485 7.3). */
export const ddvManifest = definePluginManifest({
  id: "ddv",
  name: "Design control",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["7.3.1", "7.3.2", "7.3.3", "7.3.4", "7.3.5", "7.3.6", "7.3.7", "7.3.8", "7.3.9", "7.3.10"],
  permissions: [
    { key: "ddv.admin", description: "Configure design-project numbering" },
    { key: "ddv.manage", description: "Create design projects, record inputs, outputs, transfer and design changes (project manager)" },
    { key: "ddv.review", description: "Record design reviews, verification and validation" },
    { key: "ddv.approve", description: "Approve plans, inputs, outputs, design changes and project completion" },
  ],
  recordTypes: [
    { key: "ddv.project", regulated: true },
    { key: "ddv.input", regulated: true },
    { key: "ddv.output", regulated: true },
    { key: "ddv.review", regulated: true },
    { key: "ddv.verification", regulated: true },
    { key: "ddv.validation", regulated: true },
    { key: "ddv.transfer", regulated: true },
    { key: "ddv.change", regulated: true },
  ],
  workflows: ["ddv.project"],
  events: { publishes: ["ddv.project.status_changed", "ddv.change.approved"], subscribes: [] },
  gates: { provides: ["ddv.project.complete"], consumes: ["ddv.project.complete"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
