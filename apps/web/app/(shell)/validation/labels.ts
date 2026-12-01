/** Display labels for validation (PROTOTYPE UI). */
export const KIND: Record<string, string> = { special_process: "Special process", sterile_barrier: "Sterile barrier system", sterilization: "Sterilization process", software: "Software" };
export const STAGE: Record<string, string> = { iq: "IQ — installation", oq: "OQ — operational", pq: "PQ — performance", risk_assessment: "Risk assessment", software_test: "Software test" };
export const USE: Record<string, string> = { qms: "QMS", production: "Production", measurement: "Measurement" };
export const FLAG: Record<string, { label: string; badge: string }> = {
  validated: { label: "Validated", badge: "rag-green" },
  due_soon: { label: "Revalidation due soon", badge: "rag-amber" },
  overdue: { label: "Revalidation overdue", badge: "rag-red" },
  revalidation_required: { label: "Revalidation required", badge: "rag-red" },
  not_validated: { label: "Not validated", badge: "draft" },
  retired: { label: "Retired", badge: "draft" },
};
