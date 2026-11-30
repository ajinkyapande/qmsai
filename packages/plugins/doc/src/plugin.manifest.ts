import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginManifest } from "@qms/kernel";

/** DOC plugin manifest (CLAUDE.md rule 3, PLUGIN_CONTRACT §2). */
export const docManifest = definePluginManifest({
  id: "doc",
  name: "Document & Records Control",
  version: "0.1.0",
  kernelApi: "^0.1.0",
  dependsOn: [],
  optionalDependsOn: [{ plugin: "peo", range: "^0.1.0" }],
  isoClauses: ["4.2.3", "4.2.4", "4.2.5"],
  permissions: [
    { key: "doc.admin", description: "Administer document types, templates and settings" },
    { key: "doc.document.create", description: "Create documents" },
    { key: "doc.revision.author", description: "Prepare and edit draft revisions" },
    { key: "doc.revision.check", description: "Check (review) revisions" },
    { key: "doc.revision.approve", description: "Approve and withdraw revisions" },
    { key: "doc.revision.review", description: "Complete periodic reviews of effective revisions" },
  ],
  recordTypes: [
    { key: "doc.document", regulated: true },
    { key: "doc.revision", regulated: true },
  ],
  workflows: ["doc.revision"],
  events: {
    publishes: ["doc.revision.approved", "doc.revision.effective", "doc.revision.superseded", "doc.revision.obsoleted", "doc.periodic_review.completed"],
    subscribes: [],
  },
  gates: { provides: [], consumes: ["doc.revision.make_effective"] },
  migrationsDir: resolve(dirname(fileURLToPath(import.meta.url)), "../migrations"),
});
