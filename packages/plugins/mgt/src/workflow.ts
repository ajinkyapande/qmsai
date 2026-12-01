import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Default change-control workflow (MGT-REQ-003; brief M-05: initiator → cross-functional assessment → QA Head
 * disposition → implementation → closure). Whether the approver must differ from the initiator is not in the sources:
 * tenants add a segregation-of-duties rule by publishing their own version.
 */
export const MGT_CHANGE_WORKFLOW: WorkflowDefinitionInput = {
  key: "mgt.change",
  initial: "draft",
  states: [
    { key: "draft" },
    { key: "assessment" },
    { key: "implementation" },
    { key: "closed", final: true },
    { key: "rejected", final: true },
    { key: "cancelled", final: true },
  ],
  transitions: [
    { action: "submit", from: ["draft"], to: "assessment", permission: "mgt.change.raise", signature: { meaning: "Change requested" } },
    {
      action: "approve",
      from: ["assessment"],
      to: "implementation",
      permission: "mgt.change.approve",
      gates: ["mgt.change.disposition"],
      signature: { meaning: "Approved for implementation" },
    },
    { action: "reject", from: ["assessment"], to: "rejected", permission: "mgt.change.approve", reasonRequired: true, signature: { meaning: "Rejected" } },
    {
      action: "close",
      from: ["implementation"],
      to: "closed",
      permission: "mgt.change.approve",
      gates: ["mgt.change.closure"],
      signature: { meaning: "Closed — implementation verified" },
    },
    { action: "cancel", from: ["draft", "assessment"], to: "cancelled", permission: "mgt.change.raise", reasonRequired: true },
  ],
};

/**
 * Management review workflow (MGT-REQ-034): planned → held (the chair signs the minutes; gated on a complete pack and
 * at least one output) → closed (the Management Representative, gated on done actions); cancel a planned review.
 */
export const MGT_REVIEW_WORKFLOW: WorkflowDefinitionInput = {
  key: "mgt.review",
  initial: "planned",
  states: [{ key: "planned" }, { key: "held" }, { key: "closed", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "hold", from: ["planned"], to: "held", permission: "mgt.review.approve", gates: ["mgt.review.minutes"], signature: { meaning: "Management review minutes approved" } },
    { action: "close", from: ["held"], to: "closed", permission: "mgt.review.prepare", gates: ["mgt.review.closure"] },
    { action: "cancel", from: ["planned"], to: "cancelled", permission: "mgt.review.prepare", reasonRequired: true },
  ],
};
