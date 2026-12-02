import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Batch workflow (OPS-REQ-005, 006): in progress → completed (production) → released (QA, signed, gated) or rejected
 * (QA, signed, reason); cancel an open batch with a reason.
 */
export const OPS_BATCH_WORKFLOW: WorkflowDefinitionInput = {
  key: "ops.batch",
  initial: "in_progress",
  states: [{ key: "in_progress" }, { key: "completed" }, { key: "released", final: true }, { key: "rejected", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "complete", from: ["in_progress"], to: "completed", permission: "ops.batch.record" },
    { action: "release", from: ["completed"], to: "released", permission: "ops.release", gates: ["ops.batch.release"], signature: { meaning: "Batch released" } },
    { action: "reject", from: ["completed"], to: "rejected", permission: "ops.release", reasonRequired: true, signature: { meaning: "Batch rejected" } },
    { action: "cancel", from: ["in_progress"], to: "cancelled", permission: "ops.batch.open", reasonRequired: true },
  ],
};
