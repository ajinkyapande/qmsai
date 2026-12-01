import {
  appendAuditEvent,
  createNotifications,
  getLot,
  lotUsable,
  nextNumber,
  publishEvent,
  publishWorkflowDefinition,
  registerLot,
  setLotStatus,
  setPluginEnabled,
  signRecord,
  startWorkflow,
  transition,
  type CredentialVerifier,
  type Credentials,
  type GateRegistry,
  type RefusalCode,
  type TransitionDeps,
} from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { OPS_BATCH_WORKFLOW } from "./workflow";

const key = z.string().regex(/^[a-z][a-z0-9_]*$/, "keys are lower-case words");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

/** Enables OPS with the batch (lot) numbering (OPS-REQ-001). Needs ops.admin. Audited. */
export async function installOps(client: pg.ClientBase, input: { scheme: string }): Promise<void> {
  await requirePermission(client, "ops.admin");
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.scheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.scheme}"`);
  await publishWorkflowDefinition(client, OPS_BATCH_WORKFLOW);
  await setPluginEnabled(client, { plugin: "ops", enabled: true });
  await client.query(`INSERT INTO ops.settings (tenant_id, scheme) VALUES (kernel.current_tenant_id(), $1) ON CONFLICT (tenant_id) DO UPDATE SET scheme = EXCLUDED.scheme`, [input.scheme]);
  await appendAuditEvent(client, { action: "ops.configured", recordType: "ops.settings", recordId: "ops", after: input });
}

/** A product (OPS-REQ-001). Needs ops.admin. Upsert, audited. */
export async function defineProduct(client: pg.ClientBase, input: { code: string; name: string }): Promise<void> {
  await requirePermission(client, "ops.admin");
  const code = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,29}$/, "product codes are upper-case, e.g. POUCH-100X200").parse(input.code);
  if (input.name.trim() === "") throw new Error("the product needs a name");
  await client.query(`INSERT INTO ops.product (tenant_id, code, name) VALUES (kernel.current_tenant_id(), $1, $2) ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name`, [code, input.name.trim()]);
  await appendAuditEvent(client, { action: "ops.product.defined", recordType: "ops.product", recordId: code, after: { name: input.name.trim() } });
}

const Step = z.object({
  key,
  name: z.string().trim().min(1),
  kind: z.enum(["operation", "check"]),
  parameters: z.array(z.object({ name: z.string().trim().min(1), unit: z.string().trim().default(""), min: z.number().finite().nullable().default(null), max: z.number().finite().nullable().default(null) })).default([]),
  equipmentRequired: z.boolean().default(false),
  validatedItem: z.string().trim().min(1).optional(),
});
export type RouteStep = z.output<typeof Step>;

/** A new route version for a product: the ordered steps (OPS-REQ-001). Earlier versions stay with their batches. */
export async function defineRoute(client: pg.ClientBase, input: { productCode: string; steps: z.input<typeof Step>[] }): Promise<number> {
  const userId = await requirePermission(client, "ops.admin");
  const steps = z.array(Step).min(1, "a route needs at least one step").parse(input.steps);
  if (new Set(steps.map((s) => s.key)).size !== steps.length) throw new Error("step keys must be unique in a route");
  const bad = steps.flatMap((s) => s.parameters).find((p) => p.min !== null && p.max !== null && p.min > p.max);
  if (bad !== undefined) throw new Error(`${bad.name}: the minimum is above the maximum`);
  if ((await client.query(`SELECT 1 FROM ops.product WHERE code = $1`, [input.productCode])).rowCount === 0) throw new Error(`unknown product ${input.productCode}`);
  const version = (await client.query<{ v: number }>(`SELECT COALESCE(max(version), 0) + 1 AS v FROM ops.route WHERE product_code = $1`, [input.productCode])).rows[0]?.v as number;
  await client.query(`INSERT INTO ops.route (tenant_id, product_code, version, steps, created_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)`, [input.productCode, version, JSON.stringify(steps), userId]);
  await appendAuditEvent(client, { action: "ops.route.defined", recordType: "ops.product", recordId: input.productCode, after: { version, steps } });
  return version;
}

/** Opens a batch on the product's current route; its number is the lot number, registered in quarantine (OPS-REQ-002). */
export async function openBatch(client: pg.ClientBase, input: { productCode: string; plannedQuantity: number; unit: string }): Promise<{ batchId: string; number: string }> {
  const userId = await requirePermission(client, "ops.batch.open");
  const scheme = (await client.query<{ scheme: string }>(`SELECT scheme FROM ops.settings`)).rows[0]?.scheme;
  if (scheme === undefined) throw new Error("production is not installed for this tenant");
  const product = (await client.query<{ name: string; version: number | null }>(
    `SELECT p.name, (SELECT max(version) FROM ops.route r WHERE r.product_code = p.code) AS version FROM ops.product p WHERE p.code = $1`,
    [input.productCode],
  )).rows[0];
  if (product === undefined) throw new Error(`unknown product ${input.productCode}`);
  if (product.version === null) throw new Error("the product has no route yet");
  if (!(input.plannedQuantity > 0) || input.unit.trim() === "") throw new Error("give a planned quantity and unit");
  const number = await nextNumber(client, scheme);
  const lotId = await registerLot(client, { lotNumber: number, item: product.name, kind: "product", quantity: input.plannedQuantity, unit: input.unit.trim(), origin: "ops" });
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "ops.batch", recordType: "ops.batch", recordId: id });
  await client.query(
    `INSERT INTO ops.batch (tenant_id, id, number, product_code, route_version, planned_quantity, unit, lot_id, workflow_instance_id, created_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, number, input.productCode, product.version, input.plannedQuantity, input.unit.trim(), lotId, wf.id, userId],
  );
  await appendAuditEvent(client, { action: "ops.batch.opened", recordType: "ops.batch", recordId: id, after: { number, productCode: input.productCode, routeVersion: product.version, plannedQuantity: input.plannedQuantity } });
  return { batchId: id, number };
}

export type BatchStatus = "in_progress" | "completed" | "released" | "rejected" | "cancelled";

export interface BatchView {
  batchId: string;
  number: string;
  productCode: string;
  productName: string;
  routeVersion: number;
  steps: RouteStep[];
  plannedQuantity: number;
  producedQuantity: number | null;
  rejectedQuantity: number | null;
  unit: string;
  lotId: string;
  status: BatchStatus;
  workflowInstanceId: string;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionReason: string | null;
  records: { stepIndex: number; stepKey: string; values: Record<string, number>; equipment: string[]; notes: string | null; operatorName: string; recordedAt: Date }[];
  deviations: { deviationId: string; stepKey: string; parameter: string; value: number; rangeText: string; decision: string | null; ncrRef: string | null; resolvedAt: Date | null }[];
  materials: { materialLot: string; item: string; quantity: number; unit: string }[];
  dispatches: { customer: string; quantity: number; shippedOn: string; documentRef: string | null }[];
  nextStep: RouteStep | null;
}

/** The batch and its compiled device history record (OPS-REQ-007). Throws for an unknown id (also another tenant's). */
export async function getBatch(client: pg.ClientBase, batchId: string): Promise<BatchView> {
  const { rows } = await client.query<Omit<BatchView, "records" | "deviations" | "materials" | "dispatches" | "nextStep" | "plannedQuantity" | "producedQuantity" | "rejectedQuantity"> & { plannedQuantity: string; producedQuantity: string | null; rejectedQuantity: string | null }>(
    `SELECT b.id AS "batchId", b.number, b.product_code AS "productCode", p.name AS "productName", b.route_version AS "routeVersion", r.steps,
            b.planned_quantity AS "plannedQuantity", b.produced_quantity AS "producedQuantity", b.rejected_quantity AS "rejectedQuantity", b.unit, b.lot_id AS "lotId", b.status,
            b.workflow_instance_id AS "workflowInstanceId", u.display_name AS "decidedByName", b.decided_at AS "decidedAt", b.decision_reason AS "decisionReason"
       FROM ops.batch b JOIN ops.product p ON p.tenant_id = b.tenant_id AND p.code = b.product_code
       JOIN ops.route r ON r.tenant_id = b.tenant_id AND r.product_code = b.product_code AND r.version = b.route_version
       LEFT JOIN kernel.app_user u ON u.id = b.decided_by WHERE b.id = $1`,
    [batchId],
  );
  const b = rows[0];
  if (b === undefined) throw new Error(`unknown batch ${batchId}`);
  const n = (v: string | null) => (v === null ? null : Number(v));
  const records = await client.query<BatchView["records"][number]>(
    `SELECT s.step_index AS "stepIndex", s.step_key AS "stepKey", s.values, s.equipment, s.notes, u.display_name AS "operatorName", s.recorded_at AS "recordedAt"
       FROM ops.step_record s JOIN kernel.app_user u ON u.id = s.operator_id WHERE s.batch_id = $1 ORDER BY s.step_index`,
    [batchId],
  );
  const deviations = await client.query<BatchView["deviations"][number] & { value: string }>(
    `SELECT id AS "deviationId", step_key AS "stepKey", parameter, value, range_text AS "rangeText", decision, ncr_ref AS "ncrRef", resolved_at AS "resolvedAt" FROM ops.deviation WHERE batch_id = $1 ORDER BY id`,
    [batchId],
  );
  const materials = await client.query<BatchView["materials"][number] & { quantity: string }>(`SELECT material_lot AS "materialLot", item, quantity, unit FROM ops.material WHERE batch_id = $1 ORDER BY recorded_at`, [batchId]);
  const dispatches = await client.query<BatchView["dispatches"][number] & { quantity: string }>(
    `SELECT customer, quantity, to_char(shipped_on, 'YYYY-MM-DD') AS "shippedOn", document_ref AS "documentRef" FROM ops.dispatch WHERE batch_id = $1 ORDER BY recorded_at`,
    [batchId],
  );
  return {
    ...b,
    plannedQuantity: Number(b.plannedQuantity),
    producedQuantity: n(b.producedQuantity),
    rejectedQuantity: n(b.rejectedQuantity),
    records: records.rows,
    deviations: deviations.rows.map((d) => ({ ...d, value: Number(d.value) })),
    materials: materials.rows.map((m) => ({ ...m, quantity: Number(m.quantity) })),
    dispatches: dispatches.rows.map((d) => ({ ...d, quantity: Number(d.quantity) })),
    nextStep: b.status === "in_progress" ? (b.steps[records.rows.length] ?? null) : null,
  };
}

/**
 * A check the app runs before a step is recorded (OPS-REQ-003), e.g. "equipment calibrated?" from EQP or "process
 * validated?" from VAL; it returns the problems found (empty when fine). OPS imports no other plugin.
 */
export type StepCheck = (client: pg.ClientBase, input: { step: RouteStep; equipment: string[]; on: string }) => Promise<string[]>;

const rangeText = (p: { min: number | null; max: number | null; unit: string }) => `${p.min ?? "…"}–${p.max ?? "…"}${p.unit ? ` ${p.unit}` : ""}`;

/**
 * Records the next step of a batch, e-signed by the operator (OPS-REQ-003, 004): the sequence is enforced, every
 * parameter needs a value, equipment is named when required, and the app's checks must pass. Out-of-range values
 * become deviations and QA (ops.deviation.resolve) is told.
 */
export async function recordStep(
  client: pg.ClientBase,
  deps: { verifier: CredentialVerifier; checks: StepCheck[] },
  input: { batchId: string; stepKey: string; values: Record<string, number>; equipment: string[]; notes?: string; credentials: Credentials },
): Promise<{ ok: true; deviations: number } | { ok: false; code: "refused" | "signature_rejected"; message: string }> {
  const userId = await requirePermission(client, "ops.batch.record");
  const b = await getBatch(client, input.batchId);
  if (b.status !== "in_progress") throw new Error(`the batch is ${b.status.replace("_", " ")}`);
  const step = b.nextStep as RouteStep | null;
  if (step === null) throw new Error("every step is recorded: complete the batch");
  if (step.key !== input.stepKey) return { ok: false, code: "refused", message: `steps are recorded in order: next is "${step.name}"` };
  const missing = step.parameters.find((p) => !Number.isFinite(input.values[p.name]));
  if (missing !== undefined) return { ok: false, code: "refused", message: `give a value for ${missing.name}` };
  const equipment = input.equipment.map((e) => e.trim()).filter(Boolean);
  if (step.equipmentRequired && equipment.length === 0) return { ok: false, code: "refused", message: "name the equipment used" };
  const on = (await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]?.d as string;
  const problems = (await Promise.all(deps.checks.map((check) => check(client, { step, equipment, on })))).flat();
  if (problems.length > 0) return { ok: false, code: "refused", message: problems.join("; ") };
  const values = Object.fromEntries(step.parameters.map((p) => [p.name, input.values[p.name] as number]));
  const signed = await signRecord(client, deps.verifier, {
    credentials: input.credentials,
    meaning: `Step performed — ${step.name}`,
    recordType: "ops.step_record",
    recordId: b.batchId,
    recordVersion: b.records.length + 1,
    content: { batch: b.number, step: step.key, values, equipment },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `INSERT INTO ops.step_record (tenant_id, batch_id, step_index, step_key, values, equipment, notes, operator_id, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8)`,
    [b.batchId, b.records.length, step.key, JSON.stringify(values), equipment, input.notes?.trim() || null, userId, signed.signatureId],
  );
  let deviations = 0;
  for (const p of step.parameters) {
    const v = values[p.name] as number;
    if ((p.min !== null && v < p.min) || (p.max !== null && v > p.max)) {
      await client.query(`INSERT INTO ops.deviation (tenant_id, batch_id, step_key, parameter, value, range_text) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)`, [b.batchId, step.key, p.name, v, rangeText(p)]);
      deviations += 1;
    }
  }
  await appendAuditEvent(client, { action: "ops.step.recorded", recordType: "ops.batch", recordId: b.batchId, after: { step: step.key, values, equipment, deviations } });
  if (deviations > 0) {
    const qa = await client.query<{ id: string }>(
      `SELECT DISTINCT u.id FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = 'ops.deviation.resolve' WHERE u.status = 'active'`,
    );
    await createNotifications(client, { userIds: qa.rows.map((r) => r.id), kind: "ops.deviation", title: `Out-of-range value in batch ${b.number}: ${step.name}`, link: `/production/${b.batchId}`, dedupeKey: `ops:deviation:${b.batchId}:${step.key}` });
  }
  return { ok: true, deviations };
}

/** QA resolves a deviation with a decision and the NCR number (OPS-REQ-004). Needs ops.deviation.resolve. Audited. */
export async function resolveDeviation(client: pg.ClientBase, input: { deviationId: string; decision: string; ncrRef: string }): Promise<void> {
  const userId = await requirePermission(client, "ops.deviation.resolve");
  const d = (await client.query<{ batch_id: string; resolved: boolean }>(`SELECT batch_id, resolved_at IS NOT NULL AS resolved FROM ops.deviation WHERE id = $1`, [input.deviationId])).rows[0];
  if (d === undefined) throw new Error(`unknown deviation ${input.deviationId}`);
  if (d.resolved) throw new Error("this deviation is already resolved");
  if (input.decision.trim() === "" || input.ncrRef.trim() === "") throw new Error("give the decision and the NCR number");
  await client.query(`UPDATE ops.deviation SET decision = $2, ncr_ref = $3, resolved_by = $4, resolved_at = now() WHERE id = $1`, [input.deviationId, input.decision.trim(), input.ncrRef.trim(), userId]);
  await appendAuditEvent(client, { action: "ops.deviation.resolved", recordType: "ops.batch", recordId: d.batch_id, after: { deviationId: input.deviationId, decision: input.decision.trim(), ncrRef: input.ncrRef.trim() } });
}

/** Records a material lot consumed by a batch (OPS-REQ-008). Needs ops.batch.record. Append-only. */
export async function recordMaterial(client: pg.ClientBase, input: { batchId: string; materialLot: string; item: string; quantity: number; unit: string }): Promise<void> {
  const userId = await requirePermission(client, "ops.batch.record");
  const b = await getBatch(client, input.batchId);
  if (b.status !== "in_progress" && b.status !== "completed") throw new Error(`the batch is ${b.status}`);
  if (input.materialLot.trim() === "" || input.item.trim() === "" || input.unit.trim() === "" || !(input.quantity > 0)) throw new Error("give the material lot, item, quantity and unit");
  await client.query(`INSERT INTO ops.material (tenant_id, batch_id, material_lot, item, quantity, unit, recorded_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`, [
    b.batchId,
    input.materialLot.trim(),
    input.item.trim(),
    input.quantity,
    input.unit.trim(),
    userId,
  ]);
  await appendAuditEvent(client, { action: "ops.material.recorded", recordType: "ops.batch", recordId: b.batchId, after: { materialLot: input.materialLot.trim(), quantity: input.quantity } });
}

const reasonsOf = (r: { gateResults?: { checks: { outcome: string; reason: string | null }[] }[]; message: string }) => {
  const reasons = (r.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((x): x is string => Boolean(x));
  return reasons.length > 0 ? reasons.join("; ") : r.message;
};

/** Completes the batch after its last step with the quantities produced and rejected (OPS-REQ-005). */
export async function completeBatch(client: pg.ClientBase, deps: TransitionDeps, input: { batchId: string; producedQuantity: number; rejectedQuantity: number }): Promise<{ ok: true } | { ok: false; code: RefusalCode | "refused"; message: string }> {
  const b = await getBatch(client, input.batchId);
  if (b.nextStep !== null) return { ok: false, code: "refused", message: `step "${b.nextStep.name}" is not recorded yet` };
  if (!(input.producedQuantity >= 0) || !(input.rejectedQuantity >= 0)) return { ok: false, code: "refused", message: "give the quantities produced and rejected" };
  const r = await transition(client, deps, { instanceId: b.workflowInstanceId, action: "complete", content: { batch: b.number }, recordVersion: 1, gateContext: { batchId: b.batchId } });
  if (!r.ok) return { ok: false, code: r.code, message: r.message };
  await client.query(`UPDATE ops.batch SET status = 'completed', produced_quantity = $2, rejected_quantity = $3, completed_at = now() WHERE id = $1`, [b.batchId, input.producedQuantity, input.rejectedQuantity]);
  await appendAuditEvent(client, { action: "ops.batch.completed", recordType: "ops.batch", recordId: b.batchId, after: { producedQuantity: input.producedQuantity, rejectedQuantity: input.rejectedQuantity } });
  return { ok: true };
}

/**
 * QA releases or rejects a completed batch with an e-signature (OPS-REQ-006). Release is gated (deviations resolved,
 * lot free of holds) and sets the kernel lot status with the signature, recording the releaser. Cancel ends an open
 * batch with a reason and rejects its lot.
 */
export async function decideBatch(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { batchId: string; action: "release" | "reject" | "cancel"; reason?: string; credentials?: Credentials },
): Promise<{ ok: true; status: BatchStatus } | { ok: false; code: RefusalCode; message: string }> {
  const b = await getBatch(client, input.batchId);
  const r = await transition(client, deps, {
    instanceId: b.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.credentials === undefined ? {} : { signature: { credentials: input.credentials } }),
    content: { batch: b.number, product: b.productCode, routeVersion: b.routeVersion, produced: b.producedQuantity, rejected: b.rejectedQuantity, records: b.records.length, deviations: b.deviations.map((d) => ({ parameter: d.parameter, value: d.value, ncrRef: d.ncrRef })) },
    recordVersion: 1,
    gateContext: { batchId: b.batchId },
  });
  if (!r.ok) return { ok: false, code: r.code, message: reasonsOf(r) };
  const status = r.instance.state as BatchStatus;
  const me = ((await client.query<{ id: string }>(`SELECT current_setting('app.user_id', true) AS id`)).rows as [{ id: string }])[0].id;
  await client.query(`UPDATE ops.batch SET status = $2, decided_by = $3, decided_at = now(), decision_reason = $4 WHERE id = $1`, [b.batchId, status, me, input.reason?.trim() || null]);
  await setLotStatus(client, {
    lotId: b.lotId,
    status: status === "released" ? "released" : "rejected",
    // Reject and cancel require a reason in the workflow.
    reason: status === "released" ? "Batch released" : `Batch ${status}: ${(input.reason as string).trim()}`,
    ...(r.signatureId === null ? {} : { signatureId: r.signatureId }),
  });
  if (status !== "cancelled") await publishEvent(client, { type: `ops.batch.${status}`, version: 1, payload: { batchId: b.batchId, number: b.number, productCode: b.productCode } });
  return { ok: true, status };
}

/** Records a dispatch of a usable (released, no hold) lot to a customer (OPS-REQ-008). Needs ops.dispatch. Append-only. */
export async function recordDispatch(client: pg.ClientBase, input: { batchId: string; customer: string; quantity: number; shippedOn: string; documentRef?: string }): Promise<void> {
  const userId = await requirePermission(client, "ops.dispatch");
  const b = await getBatch(client, input.batchId);
  if (!(await lotUsable(client, { lotId: b.lotId }))) throw new Error("the lot is not released or is on hold: it cannot be dispatched");
  date.parse(input.shippedOn);
  if (input.customer.trim() === "" || !(input.quantity > 0)) throw new Error("give the customer and a quantity");
  const shipped = b.dispatches.reduce((sum, d) => sum + d.quantity, 0);
  if (shipped + input.quantity > (b.producedQuantity as number)) throw new Error(`only ${(b.producedQuantity as number) - shipped} ${b.unit} remain to dispatch`);
  await client.query(`INSERT INTO ops.dispatch (tenant_id, batch_id, customer, quantity, shipped_on, document_ref, recorded_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`, [
    b.batchId,
    input.customer.trim(),
    input.quantity,
    input.shippedOn,
    input.documentRef?.trim() || null,
    userId,
  ]);
  await appendAuditEvent(client, { action: "ops.dispatch.recorded", recordType: "ops.batch", recordId: b.batchId, after: { customer: input.customer.trim(), quantity: input.quantity, shippedOn: input.shippedOn } });
  await publishEvent(client, { type: "ops.dispatch.recorded", version: 1, payload: { batchId: b.batchId, number: b.number, customer: input.customer.trim(), quantity: input.quantity } });
}

/** Forward trace of a material lot: the batches that used it and where they were shipped (OPS-REQ-008). */
export async function traceMaterialForward(client: pg.ClientBase, materialLot: string): Promise<{ batchId: string; number: string; productName: string; status: BatchStatus; customers: { customer: string; quantity: number; shippedOn: string }[] }[]> {
  const { rows } = await client.query<{ batchId: string }>(`SELECT DISTINCT batch_id AS "batchId" FROM ops.material WHERE material_lot = $1`, [materialLot]);
  const out = [];
  for (const { batchId } of rows) {
    const b = await getBatch(client, batchId);
    out.push({ batchId, number: b.number, productName: b.productName, status: b.status, customers: b.dispatches.map(({ customer, quantity, shippedOn }) => ({ customer, quantity, shippedOn })) });
  }
  return out.sort((x, y) => x.number.localeCompare(y.number));
}

/** The customers who received a lot, for advisory notices and recalls (OPS-REQ-008). */
export async function consignees(client: pg.ClientBase, lotNumber: string): Promise<{ customer: string; quantity: number; lastShippedOn: string }[]> {
  const { rows } = await client.query<{ customer: string; quantity: string; lastShippedOn: string }>(
    `SELECT d.customer, sum(d.quantity) AS quantity, to_char(max(d.shipped_on), 'YYYY-MM-DD') AS "lastShippedOn"
       FROM ops.dispatch d JOIN ops.batch b ON b.id = d.batch_id WHERE b.number = $1 GROUP BY d.customer ORDER BY d.customer`,
    [lotNumber],
  );
  return rows.map((r) => ({ ...r, quantity: Number(r.quantity) }));
}

export interface BatchListItem {
  batchId: string;
  number: string;
  productName: string;
  status: BatchStatus;
  stepsDone: number;
  stepsTotal: number;
  openDeviations: number;
  createdAt: Date;
}

/** The batch register, newest first (OPS-REQ-009). */
export async function listBatches(client: pg.ClientBase): Promise<BatchListItem[]> {
  const { rows } = await client.query<BatchListItem>(
    `SELECT b.id AS "batchId", b.number, p.name AS "productName", b.status, b.created_at AS "createdAt",
            (SELECT count(*)::int FROM ops.step_record s WHERE s.batch_id = b.id) AS "stepsDone",
            jsonb_array_length(r.steps) AS "stepsTotal",
            (SELECT count(*)::int FROM ops.deviation d WHERE d.batch_id = b.id AND d.resolved_at IS NULL) AS "openDeviations"
       FROM ops.batch b JOIN ops.product p ON p.tenant_id = b.tenant_id AND p.code = b.product_code
       JOIN ops.route r ON r.tenant_id = b.tenant_id AND r.product_code = b.product_code AND r.version = b.route_version
      ORDER BY b.created_at DESC, b.number DESC`,
  );
  return rows;
}

/** OPS's release interlock (OPS-REQ-006): every deviation resolved and the lot free of holds. Mandatory. */
export function registerOpsGates(gates: GateRegistry): void {
  gates.register("ops.batch.release", {
    id: "ops.release_ready",
    plugin: "ops",
    mandatory: true,
    async check(client, context) {
      const b = (await client.query<{ lot_id: string; open: number }>(
        `SELECT b.lot_id, (SELECT count(*)::int FROM ops.deviation d WHERE d.batch_id = b.id AND d.resolved_at IS NULL) AS open FROM ops.batch b WHERE b.id = $1`,
        [String(context.batchId)],
      )).rows[0];
      if (b === undefined) return { outcome: "fail", reason: "unknown batch" };
      if (b.open > 0) return { outcome: "fail", reason: `${b.open} deviation(s) not resolved` };
      const lot = await getLot(client, { lotId: b.lot_id });
      if (lot?.holds.some((h) => h.liftedAt === null)) return { outcome: "fail", reason: "the lot is on hold" };
      return { outcome: "pass" };
    },
  });
}
