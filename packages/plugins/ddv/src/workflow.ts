import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Design project status (DDV-REQ-011): planning → development (the plan is approved, signed) → completed (signed,
 * gated); a project can be cancelled with a reason before it completes.
 */
export const DDV_PROJECT_WORKFLOW: WorkflowDefinitionInput = {
  key: "ddv.project",
  initial: "planning",
  states: [{ key: "planning" }, { key: "development" }, { key: "completed", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "approve_plan", from: ["planning"], to: "development", permission: "ddv.approve", signature: { meaning: "Design plan approved" } },
    { action: "complete", from: ["development"], to: "completed", permission: "ddv.approve", gates: ["ddv.project.complete"], signature: { meaning: "Design project completed" } },
    { action: "cancel", from: ["planning", "development"], to: "cancelled", permission: "ddv.manage", reasonRequired: true },
  ],
};
