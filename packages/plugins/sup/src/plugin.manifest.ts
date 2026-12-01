import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** SUP plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Part 1: supplier quality register. */
export const supManifest = definePluginManifest({
  id: "sup",
  name: "Suppliers, Purchasing Quality & Outsourcing",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["4.1.5", "7.4.1", "7.4.2", "7.4.3"],
  permissions: [
    { key: "sup.admin", description: "Configure supplier classes, scopes and evaluation criteria" },
    { key: "sup.supplier.manage", description: "Register suppliers and draft quality agreements (Purchase/SCM)" },
    { key: "sup.supplier.approve", description: "Approve, condition, suspend, release, disqualify suppliers; sign agreements (QA)" },
    { key: "sup.evaluate", description: "Record signed supplier evaluations" },
  ],
  recordTypes: [
    { key: "sup.supplier", regulated: true },
    { key: "sup.approval", regulated: true },
    { key: "sup.agreement", regulated: true },
    { key: "sup.evaluation", regulated: true },
  ],
  workflows: ["sup.approval"],
  events: { publishes: ["sup.supplier.status_changed"], subscribes: [] },
  gates: { provides: ["sup.approval.approve"], consumes: ["sup.approval.approve"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
