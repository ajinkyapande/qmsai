import type { WorkflowDefinitionInput } from "@qms/kernel";

/** Complaint workflow (CUS-REQ-003, 006): open → investigated (QA signs) → closed (QA signs, gated); cancel if logged in error. */
export const CUS_COMPLAINT_WORKFLOW: WorkflowDefinitionInput = {
  key: "cus.complaint",
  initial: "open",
  states: [{ key: "open" }, { key: "investigated" }, { key: "closed", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "investigate", from: ["open"], to: "investigated", permission: "cus.complaint.investigate", signature: { meaning: "Complaint investigated" } },
    { action: "close", from: ["investigated"], to: "closed", permission: "cus.complaint.close", gates: ["cus.complaint.closure"], signature: { meaning: "Complaint closed" } },
    { action: "cancel", from: ["open"], to: "cancelled", permission: "cus.complaint.close", reasonRequired: true },
  ],
};

/** Regulatory report workflow (CUS-REQ-005; brief M-21): draft → submitted (signed) → acknowledged → closed. */
export const CUS_REPORT_WORKFLOW: WorkflowDefinitionInput = {
  key: "cus.report",
  initial: "draft",
  states: [{ key: "draft" }, { key: "submitted" }, { key: "acknowledged" }, { key: "closed", final: true }],
  transitions: [
    { action: "submit", from: ["draft"], to: "submitted", permission: "cus.report.submit", signature: { meaning: "Regulatory report submitted" } },
    { action: "acknowledge", from: ["submitted"], to: "acknowledged", permission: "cus.report.submit" },
    { action: "close", from: ["submitted", "acknowledged"], to: "closed", permission: "cus.report.submit", signature: { meaning: "Regulatory report closed" } },
  ],
};

/**
 * Advisory notice / recall workflow (CUS-REQ-012, 014): draft → approved (signed) → issued (signed) → closed (signed,
 * gated); cancel a draft with a reason. Approval and issue need at least one recipient.
 */
export const CUS_NOTICE_WORKFLOW: WorkflowDefinitionInput = {
  key: "cus.notice",
  initial: "draft",
  states: [{ key: "draft" }, { key: "approved" }, { key: "issued" }, { key: "closed", final: true }, { key: "cancelled", final: true }],
  transitions: [
    { action: "approve", from: ["draft"], to: "approved", permission: "cus.notice.approve", gates: ["cus.notice.recipients"], signature: { meaning: "Advisory notice approved" } },
    { action: "issue", from: ["approved"], to: "issued", permission: "cus.notice.approve", gates: ["cus.notice.recipients"], signature: { meaning: "Advisory notice issued" } },
    { action: "close", from: ["issued"], to: "closed", permission: "cus.notice.approve", gates: ["cus.notice.closure"], signature: { meaning: "Advisory notice closed" } },
    { action: "cancel", from: ["draft"], to: "cancelled", permission: "cus.notice.approve", reasonRequired: true },
  ],
};
