/** Display labels for change control (PROTOTYPE UI). */
export const CHANGE_STATUS: Record<string, string> = {
  draft: "Draft",
  assessment: "Impact assessment",
  implementation: "Implementation",
  closed: "Closed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
export const TASK_LABEL = { assess: "Assess impact", approve: "QA disposition", act: "Complete action", close: "Close change" } as const;
