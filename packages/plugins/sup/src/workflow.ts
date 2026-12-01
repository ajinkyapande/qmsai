import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Supplier approval per scope (SUP-REQ-003; D1B §5.2). Every transition is e-signed by a holder of
 * sup.supplier.approve (which role holds it is the tenant's answer to Q-037); all but approval need a reason.
 * Approval and release run the gate sup.approval.approve (class set, agreement in place when required).
 */
export const SUP_APPROVAL_WORKFLOW: WorkflowDefinitionInput = {
  key: "sup.approval",
  initial: "pending",
  states: [
    { key: "pending" },
    { key: "approved" },
    { key: "conditional" },
    { key: "suspended" },
    { key: "disqualified", final: true },
    { key: "discontinued", final: true },
  ],
  transitions: [
    { action: "approve", from: ["pending", "conditional"], to: "approved", permission: "sup.supplier.approve", gates: ["sup.approval.approve"], signature: { meaning: "Supplier approved" } },
    { action: "condition", from: ["approved"], to: "conditional", permission: "sup.supplier.approve", reasonRequired: true, signature: { meaning: "Supplier conditionally approved" } },
    { action: "suspend", from: ["approved", "conditional"], to: "suspended", permission: "sup.supplier.approve", reasonRequired: true, signature: { meaning: "Supplier suspended" } },
    { action: "release", from: ["suspended"], to: "approved", permission: "sup.supplier.approve", reasonRequired: true, gates: ["sup.approval.approve"], signature: { meaning: "Supplier released" } },
    { action: "disqualify", from: ["pending", "conditional", "suspended"], to: "disqualified", permission: "sup.supplier.approve", reasonRequired: true, signature: { meaning: "Supplier disqualified" } },
    { action: "discontinue", from: ["approved", "conditional", "suspended"], to: "discontinued", permission: "sup.supplier.approve", reasonRequired: true, signature: { meaning: "Supplier discontinued" } },
  ],
};
