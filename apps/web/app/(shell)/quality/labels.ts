/** Display labels for nonconformance and CAPA (PROTOTYPE UI). */
export const STAGE: Record<string, string> = { incoming: "Incoming", in_process: "In-process", finished: "Finished goods", post_delivery: "Post-delivery" };
export const NC_STATUS: Record<string, string> = { open: "Open", evaluated: "Evaluated", dispositioned: "Dispositioned", closed: "Closed", cancelled: "Cancelled" };
export const CAPA_STATUS: Record<string, string> = {
  investigation: "Investigation",
  plan_review: "Plan review",
  implementation: "Implementation",
  effectiveness: "Effectiveness check",
  closure_review: "Closure review",
  closed: "Closed",
  cancelled: "Cancelled",
};
export const DISPOSITION: Record<string, string> = { use_as_is: "Use as is (concession)", rework: "Rework", reject: "Reject / scrap", return_to_supplier: "Return to supplier" };
export const TASK: Record<string, string> = {
  evaluate: "Evaluate",
  disposition: "Disposition",
  close: "Close NCR",
  investigate: "Investigate",
  review_plan: "Review plan",
  do_action: "Complete action",
  check_effectiveness: "Check effectiveness",
  close_capa: "Close CAPA",
  conduct_audit: "Conduct audit",
  close_audit: "Close audit",
};
export const AUDIT_STATUS: Record<string, string> = { planned: "Planned", in_progress: "In progress", reported: "Reported", closed: "Closed", cancelled: "Cancelled" };
export const GRADE: Record<string, string> = { conforms: "Conforms", observation: "Observation", minor_nc: "Minor NC", major_nc: "Major NC" };
export const statusBadge = (s: string) => (["closed"].includes(s) ? "rag-green" : ["cancelled"].includes(s) ? "draft" : "rag-amber");
