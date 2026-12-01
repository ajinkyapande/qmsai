import { appendAuditEvent, completeDueItem, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import type { SignedResult } from "./agreements";
import { requirePermission } from "./permissions";
import { getSupplier, scheduleEvaluationDue } from "./suppliers";

export type Outcome = "acceptable" | "conditional" | "unacceptable";

/**
 * Records a signed supplier evaluation (SUP-REQ-006): a 0–100 score for every criterion, the weighted total, and the
 * outcome from the tenant thresholds (or the evaluator's choice when there are none). Append-only. Schedules the next
 * evaluation after the class's interval.
 */
export async function evaluateSupplier(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { supplierId: string; period: string; scores: Record<string, number>; outcome?: Outcome; comments?: string; credentials: Credentials },
): Promise<SignedResult<{ evaluationId: string; total: number; outcome: Outcome }>> {
  const userId = await requirePermission(client, "sup.evaluate");
  const s = await getSupplier(client, input.supplierId);
  const period = input.period.trim();
  if (period === "") throw new Error("name the evaluation period, e.g. FY 2026-27");
  const criteria = (await client.query<{ key: string; weight: string }>(`SELECT key, weight FROM sup.criterion ORDER BY key`)).rows;
  if (criteria.length === 0) throw new Error("no evaluation criteria are defined");
  const extra = Object.keys(input.scores).find((k) => !criteria.some((c) => c.key === k));
  if (extra !== undefined) throw new Error(`unknown criterion ${extra}`);
  let sum = 0;
  let weights = 0;
  for (const c of criteria) {
    const v = input.scores[c.key];
    if (v === undefined || !Number.isFinite(v) || v < 0 || v > 100) throw new Error(`score ${c.key} from 0 to 100`);
    sum += v * Number(c.weight);
    weights += Number(c.weight);
  }
  const total = Math.round((sum / weights) * 100) / 100;
  const t = (await client.query<{ acceptable_min: string | null; conditional_min: string | null }>(`SELECT acceptable_min, conditional_min FROM sup.evaluation_settings`)).rows[0];
  let outcome: Outcome;
  if (t?.acceptable_min != null && t.conditional_min != null) {
    outcome = total >= Number(t.acceptable_min) ? "acceptable" : total >= Number(t.conditional_min) ? "conditional" : "unacceptable";
  } else if (input.outcome !== undefined) {
    outcome = input.outcome;
  } else {
    throw new Error("choose the outcome: no thresholds are configured");
  }
  const sig = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Supplier evaluated",
    recordType: "sup.evaluation",
    recordId: s.supplierId,
    recordVersion: 1,
    content: { supplier: s.name, period, scores: input.scores, total, outcome },
  });
  if (!sig.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${sig.reason}` };
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO sup.evaluation (tenant_id, supplier_id, period, scores, total, outcome, comments, evaluated_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [s.supplierId, period, JSON.stringify(input.scores), total, outcome, input.comments?.trim() || null, userId, sig.signatureId],
  );
  const evaluationId = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "sup.supplier.evaluated", recordType: "sup.evaluation", recordId: evaluationId, after: { period, total, outcome } });
  await completeDueItem(client, { kind: "sup.evaluation_due", recordType: "sup.supplier", recordId: s.supplierId });
  const months = (await client.query<{ m: number | null }>(`SELECT evaluation_interval_months AS m FROM sup.supplier_class WHERE code = $1`, [s.classCode])).rows[0]?.m ?? null;
  if (months !== null) await scheduleEvaluationDue(client, s.supplierId, s.name, months);
  return { ok: true, evaluationId, total, outcome };
}

export interface EvaluationView {
  evaluationId: string;
  period: string;
  scores: Record<string, number>;
  total: number;
  outcome: Outcome;
  comments: string | null;
  evaluatedByName: string;
  evaluatedAt: Date;
}

/** A supplier's evaluations, newest first (SUP-REQ-006). */
export async function listEvaluations(client: pg.ClientBase, supplierId: string): Promise<EvaluationView[]> {
  const { rows } = await client.query<EvaluationView & { total: string }>(
    `SELECT e.id AS "evaluationId", e.period, e.scores, e.total, e.outcome, e.comments, u.display_name AS "evaluatedByName", e.evaluated_at AS "evaluatedAt"
       FROM sup.evaluation e JOIN kernel.app_user u ON u.id = e.evaluated_by WHERE e.supplier_id = $1 ORDER BY e.evaluated_at DESC`,
    [supplierId],
  );
  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}
