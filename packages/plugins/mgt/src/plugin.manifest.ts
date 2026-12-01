import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** MGT plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2): change control, policy and objectives, organisation, management review. */
export const mgtManifest = definePluginManifest({
  id: "mgt",
  name: "Management System",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [{ plugin: "doc", range: "^0.1.0" }],
  isoClauses: ["4.1.4", "5.3", "5.4.1", "5.4.2", "5.5.1", "5.5.2", "5.5.3", "5.6.1", "5.6.2", "5.6.3"],
  permissions: [
    { key: "mgt.admin", description: "Configure change types, assessing functions and numbering" },
    { key: "mgt.change.raise", description: "Raise change requests" },
    { key: "mgt.change.assess", description: "Assess the impact of changes for a function" },
    { key: "mgt.change.approve", description: "Approve, reject and close changes (QA Head)" },
    { key: "mgt.policy.approve", description: "Publish the quality policy (top management)" },
    { key: "mgt.objective.manage", description: "Define quality objectives and their settings (Management Representative)" },
    { key: "mgt.org.manage", description: "Maintain positions, processes and the RACI matrix (HR/Admin)" },
    { key: "mgt.org.approve", description: "Approve the org chart and RACI matrix (QA Head)" },
    { key: "mgt.comm.log", description: "Record internal communications and meeting minutes" },
    { key: "mgt.review.prepare", description: "Plan management reviews, compile the pack, record outputs and actions (Management Representative)" },
    { key: "mgt.review.approve", description: "Chair management reviews and approve the minutes (top management)" },
  ],
  recordTypes: [{ key: "mgt.change", regulated: true }, { key: "mgt.policy", regulated: true }, { key: "mgt.objective", regulated: true }, { key: "mgt.org_version", regulated: true }, { key: "mgt.mr_appointment", regulated: true }, { key: "mgt.communication", regulated: true }, { key: "mgt.review", regulated: true }],
  workflows: ["mgt.change", "mgt.review"],
  events: { publishes: ["mgt.change.approved", "mgt.change.closed", "mgt.review.held"], subscribes: ["doc.revision.effective"] },
  gates: {
    provides: ["mgt.change.disposition", "mgt.change.closure", "mgt.review.minutes", "mgt.review.closure"],
    consumes: ["mgt.change.disposition", "mgt.change.closure", "mgt.review.minutes", "mgt.review.closure"],
  },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
