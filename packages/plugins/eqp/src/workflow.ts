import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Equipment status (EQP-REQ-007): in service ↔ out of service → retired. Calibration failures and breakdowns take
 * equipment out of service through their own transitions; return to service is signed and gated.
 */
export const EQP_EQUIPMENT_WORKFLOW: WorkflowDefinitionInput = {
  key: "eqp.equipment",
  initial: "in_service",
  states: [{ key: "in_service" }, { key: "out_of_service" }, { key: "retired", final: true }],
  transitions: [
    { action: "remove", from: ["in_service"], to: "out_of_service", permission: "eqp.equipment.manage", reasonRequired: true },
    { action: "fail_calibration", from: ["in_service", "out_of_service"], to: "out_of_service", permission: "eqp.calibrate", reasonRequired: true },
    { action: "breakdown", from: ["in_service", "out_of_service"], to: "out_of_service", permission: "eqp.maintain", reasonRequired: true },
    { action: "return", from: ["out_of_service"], to: "in_service", permission: "eqp.equipment.manage", gates: ["eqp.equipment.return"], signature: { meaning: "Returned to service" } },
    { action: "retire", from: ["in_service", "out_of_service"], to: "retired", permission: "eqp.equipment.manage", reasonRequired: true },
  ],
};
