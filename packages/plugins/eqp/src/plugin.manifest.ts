import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** EQP plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Part 1: equipment, calibration, maintenance. */
export const eqpManifest = definePluginManifest({
  id: "eqp",
  name: "Equipment, Calibration & Environment",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["6.3", "7.6"],
  permissions: [
    { key: "eqp.admin", description: "Configure equipment numbering and reminders" },
    { key: "eqp.equipment.manage", description: "Register equipment, set intervals, take out of service, return to service, retire (Engineering)" },
    { key: "eqp.calibrate", description: "Record signed calibrations (QC / metrology)" },
    { key: "eqp.maintain", description: "Record preventive maintenance and breakdowns (Maintenance)" },
    { key: "eqp.impact.assess", description: "Sign impact assessments of out-of-tolerance or overdue equipment (QA)" },
  ],
  recordTypes: [
    { key: "eqp.equipment", regulated: true },
    { key: "eqp.calibration", regulated: true },
    { key: "eqp.impact_assessment", regulated: true },
  ],
  workflows: ["eqp.equipment"],
  events: { publishes: ["eqp.equipment.status_changed"], subscribes: [] },
  gates: { provides: ["eqp.equipment.return"], consumes: ["eqp.equipment.return"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
