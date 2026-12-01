import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** VAL plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Part 1: validated processes and software. */
export const valManifest = definePluginManifest({
  id: "val",
  name: "Validation",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["4.1.6", "7.5.6", "7.5.7", "7.6"],
  permissions: [
    { key: "val.admin", description: "Configure validation numbering and reminders" },
    { key: "val.manage", description: "Register validated processes and software, change versions, retire (Validation / Engineering)" },
    { key: "val.execute", description: "Record signed validation stages and trigger revalidation (Validation / Engineering)" },
    { key: "val.approve", description: "Approve validations (QA)" },
  ],
  recordTypes: [
    { key: "val.item", regulated: true },
    { key: "val.stage", regulated: true },
  ],
  workflows: ["val.item"],
  events: { publishes: ["val.item.status_changed"], subscribes: [] },
  gates: { provides: ["val.item.approve"], consumes: ["val.item.approve"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
