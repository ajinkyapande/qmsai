import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** EQP plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Equipment, calibration, maintenance and environment monitoring. */
export const eqpManifest = definePluginManifest({
  id: "eqp",
  name: "Equipment, Calibration & Environment",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["6.3", "6.4.1", "6.4.2", "7.6"],
  permissions: [
    { key: "eqp.admin", description: "Configure equipment numbering and reminders" },
    { key: "eqp.equipment.manage", description: "Register equipment, set intervals, take out of service, return to service, retire (Engineering)" },
    { key: "eqp.calibrate", description: "Record signed calibrations (QC / metrology)" },
    { key: "eqp.maintain", description: "Record preventive maintenance and breakdowns (Maintenance)" },
    { key: "eqp.impact.assess", description: "Sign impact assessments of out-of-tolerance or overdue equipment (QA)" },
    { key: "eqp.monitor", description: "Record environment readings and entry checks (monitoring team)" },
    { key: "eqp.excursion.disposition", description: "Sign environment excursion dispositions (QA Head)" },
  ],
  recordTypes: [
    { key: "eqp.equipment", regulated: true },
    { key: "eqp.calibration", regulated: true },
    { key: "eqp.impact_assessment", regulated: true },
    { key: "eqp.reading", regulated: true },
    { key: "eqp.excursion", regulated: true },
  ],
  workflows: ["eqp.equipment"],
  events: { publishes: ["eqp.equipment.status_changed", "eqp.excursion.action"], subscribes: [] },
  gates: { provides: ["eqp.equipment.return"], consumes: ["eqp.equipment.return"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
