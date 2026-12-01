import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Validation status (VAL-REQ-007): not validated → validated (QA signs, gated) ↔ revalidation required (a change,
 * with a reason) → validated again; retire with a reason.
 */
export const VAL_ITEM_WORKFLOW: WorkflowDefinitionInput = {
  key: "val.item",
  initial: "not_validated",
  states: [{ key: "not_validated" }, { key: "validated" }, { key: "revalidation_required" }, { key: "retired", final: true }],
  transitions: [
    { action: "approve", from: ["not_validated", "revalidation_required"], to: "validated", permission: "val.approve", gates: ["val.item.approve"], signature: { meaning: "Validation approved" } },
    { action: "revalidate", from: ["validated"], to: "revalidation_required", permission: "val.execute", reasonRequired: true },
    { action: "retire", from: ["not_validated", "validated", "revalidation_required"], to: "retired", permission: "val.manage", reasonRequired: true },
  ],
};
