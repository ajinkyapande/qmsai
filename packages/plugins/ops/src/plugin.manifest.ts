import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** OPS plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Part 1: batch records, release, traceability. */
export const opsManifest = definePluginManifest({
  id: "ops",
  name: "Production & Traceability",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["7.5.1", "7.5.8", "7.5.9", "8.2.6"],
  permissions: [
    { key: "ops.admin", description: "Configure batch numbering, products and routes" },
    { key: "ops.batch.open", description: "Open batches (planning / production supervisor)" },
    { key: "ops.batch.record", description: "Record batch steps, materials and completion (production)" },
    { key: "ops.deviation.resolve", description: "Resolve batch deviations (QA)" },
    { key: "ops.release", description: "Release or reject batches (QA)" },
    { key: "ops.dispatch", description: "Record dispatches (warehouse)" },
  ],
  recordTypes: [
    { key: "ops.batch", regulated: true },
    { key: "ops.step_record", regulated: true },
  ],
  workflows: ["ops.batch"],
  events: { publishes: ["ops.batch.released", "ops.batch.rejected", "ops.dispatch.recorded"], subscribes: [] },
  gates: { provides: ["ops.batch.release"], consumes: ["ops.batch.release"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
