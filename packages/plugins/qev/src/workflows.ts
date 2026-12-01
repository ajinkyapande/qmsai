import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * NCR workflow (QEV-REQ-003..005): open → evaluated (QA) → dispositioned (needs qev.nc.disposition and, checked by
 * QEV, the severity's own disposition permission) → closed (QA, gated); cancel.
 */
export const QEV_NC_WORKFLOW: WorkflowDefinitionInput = {
  key: "qev.nc",
  initial: "open",
  states: [{ key: "open" }, { key: "evaluated" }, { key: "dispositioned" }, { key: "closed", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "evaluate", from: ["open"], to: "evaluated", permission: "qev.nc.evaluate", signature: { meaning: "Nonconformance evaluated" } },
    { action: "disposition", from: ["evaluated"], to: "dispositioned", permission: "qev.nc.disposition", signature: { meaning: "Disposition approved" } },
    { action: "close", from: ["dispositioned"], to: "closed", permission: "qev.nc.close", gates: ["qev.nc.closure"], signature: { meaning: "Nonconformance closed" } },
    { action: "cancel", from: ["open", "evaluated"], to: "cancelled", permission: "qev.nc.evaluate", reasonRequired: true },
  ],
};

/**
 * CAPA workflow (QEV-REQ-007, 008; brief M-26): investigation → plan review → implementation → effectiveness →
 * closure review → closed. "Not effective" re-opens the investigation; QA may return a plan or cancel.
 */
export const QEV_CAPA_WORKFLOW: WorkflowDefinitionInput = {
  key: "qev.capa",
  initial: "investigation",
  states: [
    { key: "investigation" },
    { key: "plan_review" },
    { key: "implementation" },
    { key: "effectiveness" },
    { key: "closure_review" },
    { key: "closed", final: true },
    { key: "cancelled", final: true },
  ],
  transitions: [
    { action: "submit_plan", from: ["investigation"], to: "plan_review", permission: "qev.capa.work", gates: ["qev.capa.plan"] },
    { action: "approve_plan", from: ["plan_review"], to: "implementation", permission: "qev.capa.verify", signature: { meaning: "CAPA plan approved" } },
    { action: "return_plan", from: ["plan_review"], to: "investigation", permission: "qev.capa.verify", reasonRequired: true },
    { action: "complete", from: ["implementation"], to: "effectiveness", permission: "qev.capa.work", gates: ["qev.capa.implemented"] },
    { action: "effective", from: ["effectiveness"], to: "closure_review", permission: "qev.capa.verify", gates: ["qev.capa.check_due"], signature: { meaning: "CAPA effective" } },
    { action: "not_effective", from: ["effectiveness"], to: "investigation", permission: "qev.capa.verify", gates: ["qev.capa.check_due"], reasonRequired: true, signature: { meaning: "CAPA not effective" } },
    { action: "close", from: ["closure_review"], to: "closed", permission: "qev.capa.close", signature: { meaning: "CAPA closed" } },
    { action: "cancel", from: ["investigation", "plan_review"], to: "cancelled", permission: "qev.capa.verify", reasonRequired: true },
  ],
};

/**
 * Internal audit workflow (QEV-REQ-011, 013, 014; brief M-22): planned → in progress (auditor signs independence) →
 * reported (auditor signs the report; NC findings raise CAPAs) → closed (QA Head, gated on closed CAPAs); cancel.
 */
export const QEV_AUDIT_WORKFLOW: WorkflowDefinitionInput = {
  key: "qev.audit",
  initial: "planned",
  states: [{ key: "planned" }, { key: "in_progress" }, { key: "reported" }, { key: "closed", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "start", from: ["planned"], to: "in_progress", permission: "qev.audit.perform", signature: { meaning: "Auditor independence declared" } },
    { action: "report", from: ["in_progress"], to: "reported", permission: "qev.audit.perform", signature: { meaning: "Audit report issued" } },
    { action: "close", from: ["reported"], to: "closed", permission: "qev.audit.manage", gates: ["qev.audit.closure"], signature: { meaning: "Audit closed" } },
    { action: "cancel", from: ["planned"], to: "cancelled", permission: "qev.audit.manage", reasonRequired: true },
  ],
};
