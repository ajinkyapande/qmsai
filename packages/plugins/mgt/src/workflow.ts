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
