import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** QEV plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Part 1: nonconformance and CAPA. */
export const qevManifest = definePluginManifest({
  id: "qev",
  name: "Quality Events",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["8.3.1", "8.3.2", "8.3.3", "8.3.4", "8.5.2", "8.5.3"],
  permissions: [
    { key: "qev.admin", description: "Configure numbering, severity classes and the effectiveness-check delay" },
    { key: "qev.nc.raise", description: "Raise nonconformance reports" },
    { key: "qev.nc.evaluate", description: "Evaluate NCRs, record rework re-verification, cancel NCRs (QA)" },
    { key: "qev.nc.disposition", description: "Disposition NCRs of severities that name this permission" },
    { key: "qev.nc.close", description: "Close NCRs (QA)" },
    { key: "qev.capa.raise", description: "Raise CAPAs" },
    { key: "qev.capa.work", description: "Work on CAPAs: root cause, actions, submit plan, complete implementation (owner)" },
    { key: "qev.capa.verify", description: "Approve or return CAPA plans, verify effectiveness, cancel (QA)" },
    { key: "qev.capa.close", description: "Close CAPAs (QA Head)" },
  ],
  recordTypes: [
    { key: "qev.nc", regulated: true },
    { key: "qev.capa", regulated: true },
  ],
  workflows: ["qev.nc", "qev.capa"],
  events: { publishes: ["qev.nc.closed", "qev.capa.closed"], subscribes: [] },
  gates: { provides: ["qev.nc.closure", "qev.capa.plan", "qev.capa.implemented", "qev.capa.check_due"], consumes: ["qev.nc.closure", "qev.capa.plan", "qev.capa.implemented", "qev.capa.check_due"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
