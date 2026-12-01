import { appendAuditEvent, completeDueItem, scheduleDueItem, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { getSupplier } from "./suppliers";

export type SignedResult<T> = ({ ok: true } & T) | { ok: false; code: "signature_rejected"; message: string };

const Draft = z.object({ supplierId: z.uuid(), title: z.string().trim().min(1), reference: z.string().trim().min(1), scopeKeys: z.array(z.string().min(1)).min(1, "an agreement covers at least one scope") });

/** Drafts a quality agreement for a supplier and scopes (SUP-REQ-005). Needs sup.supplier.manage. Audited. */
export async function draftAgreement(client: pg.ClientBase, input: z.input<typeof Draft>): Promise<string> {
  await requirePermission(client, "sup.supplier.manage");
  const d = Draft.parse(input);
  await getSupplier(client, d.supplierId);
  const known = await client.query<{ key: string }>(`SELECT key FROM sup.scope WHERE key = ANY($1)`, [d.scopeKeys]);
  const unknown = d.scopeKeys.find((k) => !known.rows.some((r) => r.key === k));
  if (unknown !== undefined) throw new Error(`unknown scope ${unknown}`);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO sup.agreement (tenant_id, supplier_id, title, reference, scope_keys) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4) RETURNING id`,
    [d.supplierId, d.title, d.reference, [...new Set(d.scopeKeys)]],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "sup.agreement.drafted", recordType: "sup.agreement", recordId: id, after: d });
  return id;
}

interface AgreementRow {
  id: string;
  supplier_id: string;
  title: string;
  reference: string;
  scope_keys: string[];
  status: "draft" | "effective" | "terminated";
  review_months: number | null;
}

async function load(client: pg.ClientBase, agreementId: string): Promise<AgreementRow> {
  const { rows } = await client.query<AgreementRow>(
    `SELECT g.id, g.supplier_id, g.title, g.reference, g.scope_keys, g.status, k.agreement_review_months AS review_months
       FROM sup.agreement g JOIN sup.supplier s ON s.id = g.supplier_id LEFT JOIN sup.supplier_class k ON k.tenant_id = s.tenant_id AND k.code = s.class_code
      WHERE g.id = $1 FOR UPDATE OF g`,
    [agreementId],
  );
  const g = rows[0];
  if (g === undefined) throw new Error(`unknown agreement ${agreementId}`);
  return g;
}

async function scheduleReview(client: pg.ClientBase, g: AgreementRow, from: string): Promise<string | null> {
  if (g.review_months === null) return null;
  const due = (await client.query<{ d: string }>(`SELECT to_char($1::date + make_interval(months => $2), 'YYYY-MM-DD') AS d`, [from, g.review_months])).rows[0]?.d as string;
  await scheduleDueItem(client, {
    kind: "sup.agreement_review",
    recordType: "sup.agreement",
    recordId: g.id,
    title: `Quality agreement review due: ${g.title}`,
    link: `/suppliers/${g.supplier_id}`,
    dueAt: new Date(`${due}T00:00:00Z`),
    reminderDays: [0],
    assigneePermission: "sup.supplier.approve",
  });
  return due;
}

const signed = async (client: pg.ClientBase, verifier: CredentialVerifier, g: AgreementRow, meaning: string, credentials: Credentials, extra: Record<string, unknown>) =>
  signRecord(client, verifier, {
    credentials,
    meaning,
    recordType: "sup.agreement",
    recordId: g.id,
    recordVersion: 1,
    content: { title: g.title, reference: g.reference, scopeKeys: g.scope_keys, ...extra },
  });

/**
 * Makes a draft agreement effective from a date, signed by sup.supplier.approve (SUP-REQ-005). The review is due after
 * the supplier class's review interval, if the class has one.
 */
export async function makeAgreementEffective(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { agreementId: string; effectiveDate: string; credentials: Credentials },
): Promise<SignedResult<{ reviewDue: string | null }>> {
  await requirePermission(client, "sup.supplier.approve");
  const g = await load(client, input.agreementId);
  if (g.status !== "draft") throw new Error(`the agreement is ${g.status}`);
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD").parse(input.effectiveDate);
  const sig = await signed(client, verifier, g, "Quality agreement effective", input.credentials, { effectiveDate: input.effectiveDate });
  if (!sig.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${sig.reason}` };
  const reviewDue = await scheduleReview(client, g, input.effectiveDate);
  await client.query(`UPDATE sup.agreement SET status = 'effective', effective_date = $2, review_due = $3 WHERE id = $1`, [g.id, input.effectiveDate, reviewDue]);
  await appendAuditEvent(client, { action: "sup.agreement.effective", recordType: "sup.agreement", recordId: g.id, after: { effectiveDate: input.effectiveDate, reviewDue } });
  return { ok: true, reviewDue };
}

/** Records a signed review of an effective agreement (still valid) and sets the next review date (SUP-REQ-005). */
export async function reviewAgreement(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { agreementId: string; note: string; credentials: Credentials },
): Promise<SignedResult<{ reviewDue: string | null }>> {
  await requirePermission(client, "sup.supplier.approve");
  const g = await load(client, input.agreementId);
  if (g.status !== "effective") throw new Error(`the agreement is ${g.status}`);
  if (input.note.trim() === "") throw new Error("describe the review outcome");
  const sig = await signed(client, verifier, g, "Quality agreement reviewed", input.credentials, { note: input.note.trim() });
  if (!sig.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${sig.reason}` };
  await completeDueItem(client, { kind: "sup.agreement_review", recordType: "sup.agreement", recordId: g.id });
  const today = (await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]?.d as string;
  const reviewDue = await scheduleReview(client, g, today);
  await client.query(`UPDATE sup.agreement SET review_due = $2 WHERE id = $1`, [g.id, reviewDue]);
  await appendAuditEvent(client, { action: "sup.agreement.reviewed", recordType: "sup.agreement", recordId: g.id, reason: input.note.trim(), after: { reviewDue } });
  return { ok: true, reviewDue };
}

/** Terminates an agreement with a reason, signed; it can then no longer change (SUP-REQ-005). */
export async function terminateAgreement(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { agreementId: string; reason: string; credentials: Credentials },
): Promise<SignedResult<object>> {
  await requirePermission(client, "sup.supplier.approve");
  const g = await load(client, input.agreementId);
  if (g.status === "terminated") throw new Error("the agreement is terminated");
  const reason = input.reason.trim();
  if (reason === "") throw new Error("a reason is required");
  const sig = await signed(client, verifier, g, "Quality agreement terminated", input.credentials, { reason });
  if (!sig.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${sig.reason}` };
  await completeDueItem(client, { kind: "sup.agreement_review", recordType: "sup.agreement", recordId: g.id, status: "cancelled" });
  await client.query(`UPDATE sup.agreement SET status = 'terminated', terminated_reason = $2 WHERE id = $1`, [g.id, reason]);
  await appendAuditEvent(client, { action: "sup.agreement.terminated", recordType: "sup.agreement", recordId: g.id, reason });
  return { ok: true };
}

export interface AgreementView {
  agreementId: string;
  title: string;
  reference: string;
  scopeKeys: string[];
  status: "draft" | "effective" | "terminated";
  effectiveDate: string | null;
  reviewDue: string | null;
  terminatedReason: string | null;
}

/** A supplier's agreements, newest first (SUP-REQ-005). */
export async function listAgreements(client: pg.ClientBase, supplierId: string): Promise<AgreementView[]> {
  const { rows } = await client.query<AgreementView>(
    `SELECT id AS "agreementId", title, reference, scope_keys AS "scopeKeys", status, to_char(effective_date, 'YYYY-MM-DD') AS "effectiveDate",
            to_char(review_due, 'YYYY-MM-DD') AS "reviewDue", terminated_reason AS "terminatedReason"
       FROM sup.agreement WHERE supplier_id = $1 ORDER BY created_at DESC`,
    [supplierId],
  );
  return rows;
}
