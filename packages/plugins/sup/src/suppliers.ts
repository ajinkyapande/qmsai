import { appendAuditEvent, publishEvent, scheduleDueItem, startWorkflow, transition, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Supplier = z.object({
  name: z.string().trim().min(1),
  erpCode: z.string().trim().min(1).optional(),
  contact: z.string().trim().default(""),
  classCode: z.string().min(1).optional(),
  classRationale: z.string().trim().min(1).optional(),
});
export type SupplierFields = z.input<typeof Supplier>;

async function checkClass(client: pg.ClientBase, s: z.output<typeof Supplier>): Promise<void> {
  if ((s.classCode === undefined) !== (s.classRationale === undefined)) throw new Error("a class needs a written rationale");
  if (s.classCode !== undefined && (await client.query(`SELECT 1 FROM sup.supplier_class WHERE code = $1`, [s.classCode])).rowCount === 0) {
    throw new Error(`unknown supplier class ${s.classCode}`);
  }
}

/** Registers a supplier (SUP-REQ-002); the SAP Business Partner code links it to the vendor master. Needs sup.supplier.manage. */
export async function registerSupplier(client: pg.ClientBase, input: SupplierFields): Promise<string> {
  await requirePermission(client, "sup.supplier.manage");
  const s = Supplier.parse(input);
  await checkClass(client, s);
  if (s.erpCode !== undefined && (await client.query(`SELECT 1 FROM sup.supplier WHERE erp_code = $1`, [s.erpCode])).rowCount !== 0) {
    throw new Error(`SAP code ${s.erpCode} is already registered`);
  }
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO sup.supplier (tenant_id, name, erp_code, contact, class_code, class_rationale) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5) RETURNING id`,
    [s.name, s.erpCode ?? null, s.contact, s.classCode ?? null, s.classRationale ?? null],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "sup.supplier.registered", recordType: "sup.supplier", recordId: id, after: s });
  return id;
}

/** Changes a supplier's details or class (SUP-REQ-002). Needs sup.supplier.manage. Audited before/after. */
export async function updateSupplier(client: pg.ClientBase, input: { supplierId: string } & SupplierFields): Promise<void> {
  await requirePermission(client, "sup.supplier.manage");
  const s = Supplier.parse(input);
  await checkClass(client, s);
  const before = await getSupplier(client, input.supplierId);
  if (s.erpCode !== undefined && (await client.query(`SELECT 1 FROM sup.supplier WHERE erp_code = $1 AND id <> $2`, [s.erpCode, input.supplierId])).rowCount !== 0) {
    throw new Error(`SAP code ${s.erpCode} is already registered`);
  }
  await client.query(`UPDATE sup.supplier SET name = $2, erp_code = $3, contact = $4, class_code = $5, class_rationale = $6 WHERE id = $1`, [
    input.supplierId,
    s.name,
    s.erpCode ?? null,
    s.contact,
    s.classCode ?? null,
    s.classRationale ?? null,
  ]);
  await appendAuditEvent(client, {
    action: "sup.supplier.updated",
    recordType: "sup.supplier",
    recordId: input.supplierId,
    before: { name: before.name, erpCode: before.erpCode, contact: before.contact, classCode: before.classCode, classRationale: before.classRationale },
    after: s,
  });
}

/** Opens the approval of a supplier for a scope, in status pending (SUP-REQ-003). Needs sup.supplier.manage. */
export async function requestApproval(client: pg.ClientBase, input: { supplierId: string; scopeKey: string }): Promise<string> {
  await requirePermission(client, "sup.supplier.manage");
  await getSupplier(client, input.supplierId);
  if ((await client.query(`SELECT 1 FROM sup.scope WHERE key = $1`, [input.scopeKey])).rowCount === 0) throw new Error(`unknown scope ${input.scopeKey}`);
  if ((await client.query(`SELECT 1 FROM sup.approval WHERE supplier_id = $1 AND scope_key = $2`, [input.supplierId, input.scopeKey])).rowCount !== 0) {
    throw new Error("this supplier already has an approval record for that scope");
  }
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "sup.approval", recordType: "sup.approval", recordId: id });
  await client.query(`INSERT INTO sup.approval (tenant_id, id, supplier_id, scope_key, workflow_instance_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)`, [
    id,
    input.supplierId,
    input.scopeKey,
    wf.id,
  ]);
  await appendAuditEvent(client, { action: "sup.approval.requested", recordType: "sup.supplier", recordId: input.supplierId, after: { approvalId: id, scopeKey: input.scopeKey } });
  return id;
}

export type ApprovalAction = "approve" | "condition" | "suspend" | "release" | "disqualify" | "discontinue";
export type ApprovalStatus = "pending" | "approved" | "conditional" | "suspended" | "disqualified" | "discontinued";
export type ApprovalActionResult = { ok: true; status: ApprovalStatus } | { ok: false; code: RefusalCode; message: string };

/**
 * Moves a supplier's approval for one scope through the approval workflow (SUP-REQ-003, 004), signed. Publishes
 * sup.supplier.status_changed. A first approval starts the evaluation schedule when the class has an interval.
 */
export async function actOnApproval(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { approvalId: string; action: ApprovalAction; reason?: string; signature: { credentials: { password: string } } },
): Promise<ApprovalActionResult> {
  const { rows } = await client.query<{ supplier_id: string; scope_key: string; status: ApprovalStatus; workflow_instance_id: string }>(
    `SELECT supplier_id, scope_key, status, workflow_instance_id FROM sup.approval WHERE id = $1 FOR UPDATE`,
    [input.approvalId],
  );
  const a = rows[0];
  if (a === undefined) throw new Error(`unknown approval ${input.approvalId}`);
  const s = await getSupplier(client, a.supplier_id);
  const result = await transition(client, deps, {
    instanceId: a.workflow_instance_id,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    signature: input.signature,
    content: { supplier: s.name, erpCode: s.erpCode, classCode: s.classCode, scopeKey: a.scope_key, from: a.status, action: input.action },
    recordVersion: 1,
    gateContext: { approvalId: input.approvalId },
  });
  if (!result.ok) {
    // Say why a gate refused (e.g. "no effective quality agreement covers this scope"), not only which gate.
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((c) => c.outcome === "fail").map((c) => c.reason)).filter((r): r is string => Boolean(r));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as ApprovalStatus;
  await client.query(`UPDATE sup.approval SET status = $2, approved_at = CASE WHEN $2 = 'approved' THEN now() ELSE approved_at END WHERE id = $1`, [input.approvalId, status]);
  await publishEvent(client, {
    type: "sup.supplier.status_changed",
    version: 1,
    payload: { supplierId: a.supplier_id, erpCode: s.erpCode, scopeKey: a.scope_key, from: a.status, to: status },
  });
  if (status === "approved") await scheduleFirstEvaluation(client, a.supplier_id, s.name);
  return { ok: true, status };
}

async function scheduleFirstEvaluation(client: pg.ClientBase, supplierId: string, name: string): Promise<void> {
  const { rows } = await client.query<{ months: number | null; scheduled: boolean; evaluated: boolean }>(
    `SELECT k.evaluation_interval_months AS months,
            EXISTS (SELECT 1 FROM kernel.due_item d WHERE d.kind = 'sup.evaluation_due' AND d.record_id = s.id::text AND d.status = 'open') AS scheduled,
            EXISTS (SELECT 1 FROM sup.evaluation e WHERE e.supplier_id = s.id) AS evaluated
       FROM sup.supplier s JOIN sup.supplier_class k ON k.tenant_id = s.tenant_id AND k.code = s.class_code WHERE s.id = $1`,
    [supplierId],
  );
  const r = rows[0] as { months: number | null; scheduled: boolean; evaluated: boolean };
  if (r.months !== null && !r.scheduled && !r.evaluated) await scheduleEvaluationDue(client, supplierId, name, r.months);
}

/** Internal: the next evaluation of a supplier is due in `months` (SUP-REQ-006). */
export async function scheduleEvaluationDue(client: pg.ClientBase, supplierId: string, name: string, months: number): Promise<void> {
  const due = (await client.query<{ d: Date }>(`SELECT (current_date + make_interval(months => $1))::timestamptz AS d`, [months])).rows[0]?.d as Date;
  await scheduleDueItem(client, {
    kind: "sup.evaluation_due",
    recordType: "sup.supplier",
    recordId: supplierId,
    title: `Supplier evaluation due: ${name}`,
    link: `/suppliers/${supplierId}`,
    dueAt: due,
    reminderDays: [0],
    assigneePermission: "sup.evaluate",
  });
}

export interface SupplierView {
  supplierId: string;
  name: string;
  erpCode: string | null;
  contact: string;
  classCode: string | null;
  className: string | null;
  classRationale: string | null;
  approvals: { approvalId: string; scopeKey: string; scopeName: string; outsourced: boolean; status: ApprovalStatus; approvedAt: Date | null }[];
}

/** A supplier with its approvals per scope. Throws for an unknown id (also another tenant's). */
export async function getSupplier(client: pg.ClientBase, supplierId: string): Promise<SupplierView> {
  const { rows } = await client.query<Omit<SupplierView, "approvals">>(
    `SELECT s.id AS "supplierId", s.name, s.erp_code AS "erpCode", s.contact, s.class_code AS "classCode", k.name AS "className", s.class_rationale AS "classRationale"
       FROM sup.supplier s LEFT JOIN sup.supplier_class k ON k.tenant_id = s.tenant_id AND k.code = s.class_code WHERE s.id = $1`,
    [supplierId],
  );
  const s = rows[0];
  if (s === undefined) throw new Error(`unknown supplier ${supplierId}`);
  const approvals = await client.query<SupplierView["approvals"][number]>(
    `SELECT a.id AS "approvalId", a.scope_key AS "scopeKey", sc.name AS "scopeName", sc.outsourced, a.status, a.approved_at AS "approvedAt"
       FROM sup.approval a JOIN sup.scope sc ON sc.tenant_id = a.tenant_id AND sc.key = a.scope_key WHERE a.supplier_id = $1 ORDER BY sc.name`,
    [supplierId],
  );
  return { ...s, approvals: approvals.rows };
}

/** All suppliers by name (SUP-REQ-002). */
export async function listSuppliers(client: pg.ClientBase): Promise<{ supplierId: string; name: string; erpCode: string | null; classCode: string | null }[]> {
  const { rows } = await client.query<{ supplierId: string; name: string; erpCode: string | null; classCode: string | null }>(
    `SELECT id AS "supplierId", name, erp_code AS "erpCode", class_code AS "classCode" FROM sup.supplier ORDER BY name`,
  );
  return rows;
}

/** The audit trail of a supplier: its own events and those of its approvals' workflows (SUP-REQ-008). */
export async function supplierHistory(client: pg.ClientBase, supplierId: string): Promise<{ at: Date; actorName: string | null; action: string; reason: string | null }[]> {
  await getSupplier(client, supplierId);
  const { rows } = await client.query<{ at: Date; actorName: string | null; action: string; reason: string | null }>(
    `SELECT e.occurred_at AS at, u.display_name AS "actorName", e.action, e.reason
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id
      WHERE e.record_id = $1::text
         OR e.record_id IN (SELECT id::text FROM sup.approval WHERE supplier_id = $1::uuid)
         OR e.record_id IN (SELECT workflow_instance_id::text FROM sup.approval WHERE supplier_id = $1::uuid)
         OR e.record_id IN (SELECT id::text FROM sup.agreement WHERE supplier_id = $1::uuid)
         OR e.record_id IN (SELECT id::text FROM sup.evaluation WHERE supplier_id = $1::uuid)
      ORDER BY e.seq`,
    [supplierId],
  );
  return rows;
}
