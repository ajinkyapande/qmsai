/** Display labels for equipment (PROTOTYPE UI). */
export const KIND: Record<string, string> = { process: "Process equipment", measuring: "Measuring instrument", utility: "Utility", facility: "Facility" };
export const FLAG: Record<string, { label: string; badge: string }> = {
  ok: { label: "In service", badge: "rag-green" },
  due_soon: { label: "Due soon", badge: "rag-amber" },
  overdue: { label: "Overdue", badge: "rag-red" },
  out_of_service: { label: "Out of service", badge: "rag-red" },
  retired: { label: "Retired", badge: "draft" },
};
export const STATUS: Record<string, string> = { in_service: "In service", out_of_service: "Out of service", retired: "Retired" };
