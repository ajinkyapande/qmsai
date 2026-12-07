// Which area of the quality system each role belongs to, so the Users page can group roles instead of listing 52 in a row.
// The areas match the headings of the help topic "Roles and permissions".

export const ROLE_AREAS = ["Administration", "Documents", "Training", "Change control", "Quality system", "Quality events", "Complaints and notices", "Suppliers", "Equipment", "Validation", "Production", "Design"] as const;

export const AREA_OF_ROLE: Record<string, string> = {
  admin: "Administration",
  doc_admin: "Documents",
  author: "Documents",
  checker: "Documents",
  approver: "Documents",
  reviewer: "Documents",
  trainer: "Training",
  training_admin: "Training",
  staff: "Training",
  change_initiator: "Change control",
  qa_assessor: "Change control",
  production_assessor: "Change control",
  qa_head: "Change control",
  mgt_admin: "Change control",
  top_management: "Quality system",
  management_rep: "Quality system",
  org_admin: "Quality system",
  org_approver: "Quality system",
  comm_logger: "Quality system",
  review_preparer: "Quality system",
  review_chair: "Quality system",
  nc_raiser: "Quality events",
  qa_quality: "Quality events",
  qa_head_quality: "Quality events",
  capa_owner: "Quality events",
  qev_admin: "Quality events",
  internal_auditor: "Quality events",
  customer_service: "Complaints and notices",
  qa_complaints: "Complaints and notices",
  regulatory_affairs: "Complaints and notices",
  cus_admin: "Complaints and notices",
  notice_coordinator: "Complaints and notices",
  notice_approver: "Complaints and notices",
  scm: "Suppliers",
  supplier_approver: "Suppliers",
  supplier_evaluator: "Suppliers",
  sup_admin: "Suppliers",
  engineering: "Equipment",
  metrology: "Equipment",
  qa_equipment: "Equipment",
  env_monitor: "Equipment",
  eqp_admin: "Equipment",
  validation_engineer: "Validation",
  validation_approver: "Validation",
  val_admin: "Validation",
  production: "Production",
  qa_release: "Production",
  ops_admin: "Production",
  design_manager: "Design",
  design_review: "Design",
  design_approver: "Design",
  ddv_admin: "Design",
};

/** Groups roles by area, in the order of ROLE_AREAS; roles not listed fall under "Other". */
export function groupRoles<T extends { key: string }>(roles: T[]): { area: string; roles: T[] }[] {
  const areas = [...ROLE_AREAS, "Other"] as string[];
  return areas.map((area) => ({ area, roles: roles.filter((r) => (AREA_OF_ROLE[r.key] ?? "Other") === area) })).filter((g) => g.roles.length > 0);
}
