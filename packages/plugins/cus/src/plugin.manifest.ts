import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** CUS plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). Complaints, regulatory reporting, advisory notices and recall. */
export const cusManifest = definePluginManifest({
  id: "cus",
  name: "Customer & Post-market",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [],
  isoClauses: ["7.2.3", "8.2.1", "8.2.2", "8.2.3", "8.3.3"],
  permissions: [
    { key: "cus.admin", description: "Configure numbering, screening questions and report types / deadlines" },
    { key: "cus.complaint.log", description: "Log customer complaints (customer service)" },
    { key: "cus.complaint.investigate", description: "Investigate complaints and record the customer response (QA)" },
    { key: "cus.complaint.close", description: "Close or cancel complaints (QA)" },
    { key: "cus.reportability.decide", description: "Decide reportability (regulatory affairs)" },
    { key: "cus.report.submit", description: "Submit and track regulatory reports (regulatory affairs)" },
    { key: "cus.notice.raise", description: "Raise advisory notices / recalls and track recipients and authorities" },
    { key: "cus.notice.approve", description: "Approve, issue and close advisory notices / recalls (Q-022)" },
  ],
  recordTypes: [
    { key: "cus.complaint", regulated: true },
    { key: "cus.report", regulated: true },
    { key: "cus.notice", regulated: true },
  ],
  workflows: ["cus.complaint", "cus.report", "cus.notice"],
  events: { publishes: ["cus.complaint.closed", "cus.report.submitted", "cus.notice.issued", "cus.notice.closed"], subscribes: [] },
  gates: { provides: ["cus.complaint.closure", "cus.notice.recipients", "cus.notice.closure"], consumes: ["cus.complaint.closure", "cus.notice.recipients", "cus.notice.closure"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
