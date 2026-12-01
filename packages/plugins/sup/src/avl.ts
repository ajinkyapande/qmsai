import type pg from "pg";
import type { ApprovalStatus } from "./suppliers";

export interface AvlRow {
  supplierId: string;
  supplierName: string;
  erpCode: string | null;
  classCode: string | null;
  scopeKey: string;
  scopeName: string;
  outsourced: boolean;
  status: ApprovalStatus;
  approvedAt: Date | null;
  agreement: { status: "effective" | "none"; reviewDue: string | null };
  lastEvaluation: { period: string; total: number; outcome: string } | null;
  nextEvaluationDue: string | null;
}

/** The Approved Vendor List (SUP-REQ-007): every supplier × scope with approval, agreement and evaluation status. */
export async function approvedVendorList(client: pg.ClientBase): Promise<AvlRow[]> {
  const { rows } = await client.query<Omit<AvlRow, "agreement" | "lastEvaluation"> & { agreement_review: string | null; has_agreement: boolean; ev_period: string | null; ev_total: string | null; ev_outcome: string | null }>(
    `SELECT s.id AS "supplierId", s.name AS "supplierName", s.erp_code AS "erpCode", s.class_code AS "classCode", a.scope_key AS "scopeKey", sc.name AS "scopeName",
            sc.outsourced, a.status, a.approved_at AS "approvedAt",
            g.has_agreement, g.agreement_review,
            ev.period AS ev_period, ev.total AS ev_total, ev.outcome AS ev_outcome,
            (SELECT to_char(min(d.due_at), 'YYYY-MM-DD') FROM kernel.due_item d WHERE d.kind = 'sup.evaluation_due' AND d.record_id = s.id::text AND d.status = 'open') AS "nextEvaluationDue"
       FROM sup.approval a
       JOIN sup.supplier s ON s.id = a.supplier_id
       JOIN sup.scope sc ON sc.tenant_id = a.tenant_id AND sc.key = a.scope_key
       LEFT JOIN LATERAL (SELECT true AS has_agreement, to_char(min(x.review_due), 'YYYY-MM-DD') AS agreement_review FROM sup.agreement x
                           WHERE x.supplier_id = s.id AND x.status = 'effective' AND a.scope_key = ANY(x.scope_keys) HAVING count(*) > 0) g ON true
       LEFT JOIN LATERAL (SELECT e.period, e.total, e.outcome FROM sup.evaluation e WHERE e.supplier_id = s.id ORDER BY e.evaluated_at DESC LIMIT 1) ev ON true
      ORDER BY s.name, sc.name`,
  );
  return rows.map(({ has_agreement, agreement_review, ev_period, ev_total, ev_outcome, ...r }) => ({
    ...r,
    agreement: { status: has_agreement ? "effective" : "none", reviewDue: agreement_review },
    lastEvaluation: ev_period === null ? null : { period: ev_period, total: Number(ev_total), outcome: ev_outcome as string },
  }));
}

/** Whether a supplier (by id or SAP code) is approved for a scope (SUP-REQ-007): its status, or null when not listed. */
export async function approvalFor(client: pg.ClientBase, input: { supplierId?: string; erpCode?: string; scopeKey: string }): Promise<ApprovalStatus | null> {
  const { rows } = await client.query<{ status: ApprovalStatus }>(
    `SELECT a.status FROM sup.approval a JOIN sup.supplier s ON s.id = a.supplier_id
      WHERE a.scope_key = $3 AND (s.id = $1::uuid OR s.erp_code = $2)`,
    [input.supplierId ?? null, input.erpCode ?? null, input.scopeKey],
  );
  return rows[0]?.status ?? null;
}
