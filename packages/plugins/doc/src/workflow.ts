import type { WorkflowDefinitionInput } from "@qms/kernel";

/**
 * Default revision approval workflow (DOC plan §4; CLAUDE.md: author -> checker -> approver).
 * Signature meanings are defaults pending Q-056; tenants can publish their own version.
 * Effective / superseded / obsolete are revision statuses managed by DOC after "approved".
 */
export const DOC_REVISION_WORKFLOW: WorkflowDefinitionInput = {
  key: "doc.revision",
  initial: "draft",
  states: [{ key: "draft" }, { key: "in_review" }, { key: "pending_approval" }, { key: "approved" }, { key: "withdrawn", final: true }],
  transitions: [
    { action: "submit", from: ["draft"], to: "in_review", permission: "doc.revision.author", signature: { meaning: "Prepared" } },
    { action: "return", from: ["in_review", "pending_approval"], to: "draft", permission: "doc.revision.check", reasonRequired: true },
    {
      action: "check",
      from: ["in_review"],
      to: "pending_approval",
      permission: "doc.revision.check",
      sod: { notSameUserAs: ["submit"] },
      signature: { meaning: "Checked — reviewed for adequacy" },
    },
    { action: "reject", from: ["pending_approval"], to: "draft", permission: "doc.revision.approve", reasonRequired: true },
    {
      action: "approve",
      from: ["pending_approval"],
      to: "approved",
      permission: "doc.revision.approve",
      sod: { notSameUserAs: ["submit", "check"] },
      signature: { meaning: "Approved for issue" },
    },
    {
      action: "withdraw",
      from: ["draft", "in_review", "pending_approval", "approved"],
      to: "withdrawn",
      permission: "doc.revision.approve",
      reasonRequired: true,
      signature: { meaning: "Withdrawn" },
    },
  ],
};
