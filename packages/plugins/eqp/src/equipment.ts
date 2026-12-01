import {
  appendAuditEvent,
  completeDueItem,
  createNotifications,
  nextNumber,
  publishEvent,
  publishWorkflowDefinition,
  scheduleDueItem,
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
import { EQP_EQUIPMENT_WORKFLOW } from "./workflow";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

/** Enables EQP: numbering and the reminder days before due dates (EQP-REQ-001). Needs eqp.admin. Audited. */
export async function installEqp(client: pg.ClientBase, input: { scheme: string; reminderDays: number[] }): Promise<void> {
  await requirePermission(client, "eqp.admin");
  const days = z.array(z.number().int().min(0)).min(1, "give at least one reminder day").parse(input.reminderDays);
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.scheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.scheme}"`);
  await publishWorkflowDefinition(client, EQP_EQUIPMENT_WORKFLOW);
  await setPluginEnabled(client, { plugin: "eqp", enabled: true });
  await client.query(
    `INSERT INTO eqp.settings (tenant_id, scheme, reminder_days) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT (tenant_id) DO UPDATE SET scheme = EXCLUDED.scheme, reminder_days = EXCLUDED.reminder_days`,
    [input.scheme, days],
  );
  await appendAuditEvent(client, { action: "eqp.configured", recordType: "eqp.settings", recordId: "eqp", after: { scheme: input.scheme, reminderDays: days } });
}

async function settings(client: pg.ClientBase): Promise<{ scheme: string; reminderDays: number[] }> {
  const s = (await client.query<{ scheme: string; reminderDays: number[] }>(`SELECT scheme, reminder_days AS "reminderDays" FROM eqp.settings`)).rows[0];
  if (s === undefined) throw new Error("equipment management is not installed for this tenant");
  return s;
}

const Fields = z.object({
  name: z.string().trim().min(1),
  kind: z.enum(["process", "measuring", "utility", "facility"]),
  location: z.string().trim().min(1),
  manufacturer: z.string().trim().min(1).optional(),
  model: z.string().trim().min(1).optional(),
  serial: z.string().trim().min(1).optional(),
  responsibleUserId: z.uuid(),
  range: z.string().trim().min(1).optional(),
  accuracy: z.string().trim().min(1).optional(),
  traceability: z.string().trim().min(1).optional(),
  calibrationMonths: z.number().int().min(1).optional(),
  maintenanceMonths: z.number().int().min(1).optional(),
  calibrationDue: date.optional(),
  maintenanceDue: date.optional(),
});
export type EquipmentFields = z.input<typeof Fields>;

const today = async (client: pg.ClientBase) => (await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]?.d as string;
const addMonths = async (client: pg.ClientBase, from: string, months: number) =>
  (await client.query<{ d: string }>(`SELECT to_char($1::date + make_interval(months => $2), 'YYYY-MM-DD') AS d`, [from, months])).rows[0]?.d as string;

/** Replaces the open due item of a kind for one piece of equipment (EQP-REQ-003). */
async function reschedule(client: pg.ClientBase, e: { id: string; number: string; name: string; responsibleUserId: string }, kind: "calibration" | "maintenance", due: string | null): Promise<void> {
  await completeDueItem(client, { kind: `eqp.${kind}_due`, recordType: "eqp.equipment", recordId: e.id, status: "cancelled" });
  if (due === null) return;
  const { reminderDays } = await settings(client);
  await scheduleDueItem(client, {
    kind: `eqp.${kind}_due`,
    recordType: "eqp.equipment",
    recordId: e.id,
    title: `${kind === "calibration" ? "Calibration" : "Maintenance"} due: ${e.number} ${e.name}`,
    link: `/equipment/${e.id}`,
    dueAt: new Date(`${due}T00:00:00Z`),
    reminderDays,
    assigneeUserId: e.responsibleUserId,
  });
}

/**
 * Registers equipment in service (EQP-REQ-002, 003). Measuring instruments need range and accuracy. With an interval
 * but no first due date, the first calibration / maintenance is due today. Needs eqp.equipment.manage. Audited.
 */
export async function registerEquipment(client: pg.ClientBase, input: EquipmentFields): Promise<{ equipmentId: string; number: string }> {
  await requirePermission(client, "eqp.equipment.manage");
  const f = Fields.parse(input);
  const { scheme } = await settings(client);
  if (f.kind === "measuring" && (f.range === undefined || f.accuracy === undefined)) throw new Error("a measuring instrument needs its range and required accuracy (7.6)");
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [f.responsibleUserId])).rowCount === 0) throw new Error("the responsible person must be an active user");
  const now = await today(client);
  const calibrationDue = f.calibrationMonths === undefined ? null : (f.calibrationDue ?? now);
  const maintenanceDue = f.maintenanceMonths === undefined ? null : (f.maintenanceDue ?? now);
  const number = await nextNumber(client, scheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "eqp.equipment", recordType: "eqp.equipment", recordId: id });
  await client.query(
    `INSERT INTO eqp.equipment (tenant_id, id, number, name, kind, location, manufacturer, model, serial, responsible_user_id, range, accuracy, traceability,
                                calibration_months, maintenance_months, calibration_due, maintenance_due, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [id, number, f.name, f.kind, f.location, f.manufacturer ?? null, f.model ?? null, f.serial ?? null, f.responsibleUserId, f.range ?? null, f.accuracy ?? null, f.traceability ?? null,
      f.calibrationMonths ?? null, f.maintenanceMonths ?? null, calibrationDue, maintenanceDue, wf.id],
  );
  const e = { id, number, name: f.name, responsibleUserId: f.responsibleUserId };
  await reschedule(client, e, "calibration", calibrationDue);
  await reschedule(client, e, "maintenance", maintenanceDue);
  await appendAuditEvent(client, { action: "eqp.equipment.registered", recordType: "eqp.equipment", recordId: id, after: { number, ...f, calibrationDue, maintenanceDue } });
  return { equipmentId: id, number };
}

/** Changes the calibration / maintenance intervals and next due dates (EQP-REQ-003). Needs eqp.equipment.manage. Audited. */
export async function updateSchedule(
  client: pg.ClientBase,
  input: { equipmentId: string; calibrationMonths: number | null; maintenanceMonths: number | null; calibrationDue: string | null; maintenanceDue: string | null; reason: string },
): Promise<void> {
  await requirePermission(client, "eqp.equipment.manage");
  const e = await getEquipment(client, input.equipmentId);
  if (input.reason.trim() === "") throw new Error("a reason is required");
  const months = z.number().int().min(1).nullable();
  months.parse(input.calibrationMonths);
  months.parse(input.maintenanceMonths);
  date.nullable().parse(input.calibrationDue);
  date.nullable().parse(input.maintenanceDue);
  if ((input.calibrationMonths === null) !== (input.calibrationDue === null) || (input.maintenanceMonths === null) !== (input.maintenanceDue === null)) {
    throw new Error("an interval needs a next due date, and no interval means no due date");
  }
  await client.query(
    `UPDATE eqp.equipment SET calibration_months = $2, maintenance_months = $3, calibration_due = $4, maintenance_due = $5 WHERE id = $1`,
    [e.equipmentId, input.calibrationMonths, input.maintenanceMonths, input.calibrationDue, input.maintenanceDue],
  );
  const ref = { id: e.equipmentId, number: e.number, name: e.name, responsibleUserId: e.responsibleUserId };
  await reschedule(client, ref, "calibration", input.calibrationDue);
  await reschedule(client, ref, "maintenance", input.maintenanceDue);
  await appendAuditEvent(client, {
    action: "eqp.schedule.changed",
    recordType: "eqp.equipment",
    recordId: e.equipmentId,
    reason: input.reason.trim(),
    before: { calibrationMonths: e.calibrationMonths, maintenanceMonths: e.maintenanceMonths, calibrationDue: e.calibrationDue, maintenanceDue: e.maintenanceDue },
    after: { calibrationMonths: input.calibrationMonths, maintenanceMonths: input.maintenanceMonths, calibrationDue: input.calibrationDue, maintenanceDue: input.maintenanceDue },
  });
}

export type EquipmentState = "in_service" | "out_of_service" | "retired";

export interface EquipmentView {
  equipmentId: string;
  number: string;
  name: string;
  kind: "process" | "measuring" | "utility" | "facility";
  location: string;
  manufacturer: string | null;
  model: string | null;
  serial: string | null;
  responsibleUserId: string;
  responsibleName: string;
  range: string | null;
  accuracy: string | null;
  traceability: string | null;
  calibrationMonths: number | null;
  maintenanceMonths: number | null;
  calibrationDue: string | null;
  maintenanceDue: string | null;
  status: EquipmentState;
  workflowInstanceId: string;
  calibrations: { calibrationId: string; performedOn: string; provider: string; certificateRef: string; asFoundOk: boolean; asLeft: string; notes: string | null; recordedByName: string }[];
  maintenance: { kind: "preventive" | "breakdown"; performedOn: string; description: string; rootCause: string | null; productImpact: string | null; recordedByName: string }[];
  assessments: { assessmentId: string; trigger: "out_of_tolerance" | "overdue"; openedAt: Date; periodFrom: string | null; periodTo: string | null; affected: string | null; conclusion: string | null; ncrRef: string | null; assessedByName: string | null; assessedAt: Date | null }[];
}

/** One piece of equipment with its calibrations, maintenance and impact assessments (EQP-REQ-008). */
export async function getEquipment(client: pg.ClientBase, equipmentId: string): Promise<EquipmentView> {
  const { rows } = await client.query<Omit<EquipmentView, "calibrations" | "maintenance" | "assessments">>(
    `SELECT e.id AS "equipmentId", e.number, e.name, e.kind, e.location, e.manufacturer, e.model, e.serial, e.responsible_user_id AS "responsibleUserId",
            u.display_name AS "responsibleName", e.range, e.accuracy, e.traceability, e.calibration_months AS "calibrationMonths",
            e.maintenance_months AS "maintenanceMonths", to_char(e.calibration_due, 'YYYY-MM-DD') AS "calibrationDue",
            to_char(e.maintenance_due, 'YYYY-MM-DD') AS "maintenanceDue", e.status, e.workflow_instance_id AS "workflowInstanceId"
       FROM eqp.equipment e JOIN kernel.app_user u ON u.id = e.responsible_user_id WHERE e.id = $1`,
    [equipmentId],
  );
  const e = rows[0];
  if (e === undefined) throw new Error(`unknown equipment ${equipmentId}`);
  const calibrations = await client.query<EquipmentView["calibrations"][number]>(
    `SELECT c.id AS "calibrationId", to_char(c.performed_on, 'YYYY-MM-DD') AS "performedOn", c.provider, c.certificate_ref AS "certificateRef", c.as_found_ok AS "asFoundOk",
            c.as_left AS "asLeft", c.notes, u.display_name AS "recordedByName"
       FROM eqp.calibration c JOIN kernel.app_user u ON u.id = c.recorded_by WHERE c.equipment_id = $1 ORDER BY c.performed_on DESC, c.recorded_at DESC`,
    [equipmentId],
  );
  const maintenance = await client.query<EquipmentView["maintenance"][number]>(
    `SELECT m.kind, to_char(m.performed_on, 'YYYY-MM-DD') AS "performedOn", m.description, m.root_cause AS "rootCause", m.product_impact AS "productImpact", u.display_name AS "recordedByName"
       FROM eqp.maintenance m JOIN kernel.app_user u ON u.id = m.recorded_by WHERE m.equipment_id = $1 ORDER BY m.performed_on DESC, m.recorded_at DESC`,
    [equipmentId],
  );
  const assessments = await client.query<EquipmentView["assessments"][number]>(
    `SELECT a.id AS "assessmentId", a.trigger, a.opened_at AS "openedAt", to_char(a.period_from, 'YYYY-MM-DD') AS "periodFrom", to_char(a.period_to, 'YYYY-MM-DD') AS "periodTo",
            a.affected, a.conclusion, a.ncr_ref AS "ncrRef", u.display_name AS "assessedByName", a.assessed_at AS "assessedAt"
       FROM eqp.impact_assessment a LEFT JOIN kernel.app_user u ON u.id = a.assessed_by WHERE a.equipment_id = $1 ORDER BY a.opened_at DESC`,
    [equipmentId],
  );
  return { ...e, calibrations: calibrations.rows, maintenance: maintenance.rows, assessments: assessments.rows };
}

const reasonsOf = (r: { gateResults?: { checks: { outcome: string; reason: string | null }[] }[]; message: string }) => {
  const reasons = (r.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((x): x is string => Boolean(x));
  return reasons.length > 0 ? reasons.join("; ") : r.message;
};

/** Internal: runs a status transition and keeps the equipment row and the event in step. */
async function move(client: pg.ClientBase, deps: TransitionDeps, e: EquipmentView, action: string, extra: { reason?: string; signature?: { credentials: Credentials } }) {
  const result = await transition(client, deps, {
    instanceId: e.workflowInstanceId,
    action,
    ...extra,
    content: { number: e.number, name: e.name, calibrationDue: e.calibrationDue, action },
    recordVersion: 1,
    gateContext: { equipmentId: e.equipmentId },
  });
  if (!result.ok) return result;
  const status = result.instance.state as EquipmentState;
  await client.query(`UPDATE eqp.equipment SET status = $2 WHERE id = $1`, [e.equipmentId, status]);
  await publishEvent(client, { type: "eqp.equipment.status_changed", version: 1, payload: { equipmentId: e.equipmentId, number: e.number, from: e.status, to: status } });
  if (status === "retired") {
    await completeDueItem(client, { kind: "eqp.calibration_due", recordType: "eqp.equipment", recordId: e.equipmentId, status: "cancelled" });
    await completeDueItem(client, { kind: "eqp.maintenance_due", recordType: "eqp.equipment", recordId: e.equipmentId, status: "cancelled" });
  }
  return result;
}

/** Opens an impact assessment and tells holders of eqp.impact.assess. */
async function openAssessment(client: pg.ClientBase, e: EquipmentView, trigger: "out_of_tolerance" | "overdue", calibrationId: string | null): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO eqp.impact_assessment (tenant_id, equipment_id, calibration_id, trigger) VALUES (kernel.current_tenant_id(), $1, $2, $3) RETURNING id`,
    [e.equipmentId, calibrationId, trigger],
  );
  const id = (rows as [{ id: string }])[0].id;
  const assessors = await client.query<{ id: string }>(
    `SELECT DISTINCT u.id FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = 'eqp.impact.assess' WHERE u.status = 'active'`,
  );
  await createNotifications(client, { userIds: assessors.rows.map((a) => a.id), kind: "eqp.impact_assessment", title: `Impact assessment needed: ${e.number} ${e.name}`, link: `/equipment/${e.equipmentId}`, dedupeKey: `eqp:impact:${id}` });
  await appendAuditEvent(client, { action: "eqp.impact.opened", recordType: "eqp.equipment", recordId: e.equipmentId, after: { assessmentId: id, trigger } });
  return id;
}

export type SignedResult<T> = ({ ok: true } & T) | { ok: false; code: RefusalCode | "signature_rejected"; message: string };

/**
 * Records a signed calibration (EQP-REQ-004) and sets the next due date from the interval. As found out of tolerance,
 * the equipment goes out of service and an impact assessment is opened (validity of previous results, 7.6).
 */
export async function recordCalibration(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { equipmentId: string; performedOn: string; provider: string; certificateRef: string; asFoundOk: boolean; asLeft: string; notes?: string; credentials: Credentials },
): Promise<SignedResult<{ calibrationId: string; nextDue: string | null; assessmentId: string | null }>> {
  const userId = await requirePermission(client, "eqp.calibrate");
  const e = await getEquipment(client, input.equipmentId);
  if (e.status === "retired") throw new Error("retired equipment is not calibrated");
  date.parse(input.performedOn);
  if (input.provider.trim() === "" || input.certificateRef.trim() === "" || input.asLeft.trim() === "") throw new Error("give the provider, the certificate reference and the as-left result");
  const signed = await signRecord(client, deps.verifier, {
    credentials: input.credentials,
    meaning: "Calibration recorded",
    recordType: "eqp.calibration",
    recordId: e.equipmentId,
    recordVersion: 1,
    content: { number: e.number, performedOn: input.performedOn, provider: input.provider.trim(), certificateRef: input.certificateRef.trim(), asFoundOk: input.asFoundOk, asLeft: input.asLeft.trim() },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO eqp.calibration (tenant_id, equipment_id, performed_on, provider, certificate_ref, as_found_ok, as_left, notes, recorded_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [e.equipmentId, input.performedOn, input.provider.trim(), input.certificateRef.trim(), input.asFoundOk, input.asLeft.trim(), input.notes?.trim() || null, userId, signed.signatureId],
  );
  const calibrationId = (rows as [{ id: string }])[0].id;
  const nextDue = e.calibrationMonths === null ? null : await addMonths(client, input.performedOn, e.calibrationMonths);
  await client.query(`UPDATE eqp.equipment SET calibration_due = $2 WHERE id = $1`, [e.equipmentId, nextDue]);
  await reschedule(client, { id: e.equipmentId, number: e.number, name: e.name, responsibleUserId: e.responsibleUserId }, "calibration", nextDue);
  await appendAuditEvent(client, { action: "eqp.calibration.recorded", recordType: "eqp.equipment", recordId: e.equipmentId, after: { calibrationId, performedOn: input.performedOn, asFoundOk: input.asFoundOk, nextDue } });
  let assessmentId: string | null = null;
  if (!input.asFoundOk) {
    await move(client, deps, e, "fail_calibration", { reason: `As found out of tolerance (${input.certificateRef.trim()})` });
    assessmentId = await openAssessment(client, e, "out_of_tolerance", calibrationId);
  }
  return { ok: true, calibrationId, nextDue, assessmentId };
}

/**
 * Records preventive maintenance (sets the next due date) or a breakdown (root cause and product impact required;
 * the equipment goes out of service) (EQP-REQ-006). Needs eqp.maintain. Append-only, audited.
 */
export async function recordMaintenance(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { equipmentId: string; kind: "preventive" | "breakdown"; performedOn: string; description: string; rootCause?: string; productImpact?: string },
): Promise<{ nextDue: string | null }> {
  const userId = await requirePermission(client, "eqp.maintain");
  const e = await getEquipment(client, input.equipmentId);
  if (e.status === "retired") throw new Error("retired equipment is not maintained");
  date.parse(input.performedOn);
  if (input.description.trim() === "") throw new Error("describe the work");
  const breakdown = input.kind === "breakdown";
  if (breakdown && ((input.rootCause ?? "").trim() === "" || (input.productImpact ?? "").trim() === "")) throw new Error("a breakdown needs the root cause and the impact on product");
  await client.query(
    `INSERT INTO eqp.maintenance (tenant_id, equipment_id, kind, performed_on, description, root_cause, product_impact, recorded_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7)`,
    [e.equipmentId, input.kind, input.performedOn, input.description.trim(), breakdown ? (input.rootCause as string).trim() : null, breakdown ? (input.productImpact as string).trim() : null, userId],
  );
  await appendAuditEvent(client, { action: `eqp.maintenance.${input.kind}`, recordType: "eqp.equipment", recordId: e.equipmentId, after: { performedOn: input.performedOn, description: input.description.trim() } });
  if (breakdown) {
    // Always allowed here: the equipment is in or out of service and the caller holds eqp.maintain.
    await move(client, deps, e, "breakdown", { reason: `Breakdown: ${input.description.trim()}` });
    return { nextDue: e.maintenanceDue };
  }
  const nextDue = e.maintenanceMonths === null ? null : await addMonths(client, input.performedOn, e.maintenanceMonths);
  await client.query(`UPDATE eqp.equipment SET maintenance_due = $2 WHERE id = $1`, [e.equipmentId, nextDue]);
  await reschedule(client, { id: e.equipmentId, number: e.number, name: e.name, responsibleUserId: e.responsibleUserId }, "maintenance", nextDue);
  return { nextDue };
}

/** QA opens an impact assessment because an overdue instrument may have been used (EQP-REQ-005; brief M-19). */
export async function openOverdueAssessment(client: pg.ClientBase, input: { equipmentId: string }): Promise<string> {
  await requirePermission(client, "eqp.impact.assess");
  const e = await getEquipment(client, input.equipmentId);
  if (e.assessments.some((a) => a.assessedAt === null)) throw new Error("an impact assessment is already open for this equipment");
  return openAssessment(client, e, "overdue", null);
}

/** QA signs an impact assessment: period, product / lots affected, conclusion, NCR number (EQP-REQ-005). */
export async function assessImpact(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { assessmentId: string; periodFrom: string; periodTo: string; affected: string; conclusion: string; ncrRef?: string; credentials: Credentials },
): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "eqp.impact.assess");
  const a = (await client.query<{ equipment_id: string; signed: boolean }>(`SELECT equipment_id, signature_id IS NOT NULL AS signed FROM eqp.impact_assessment WHERE id = $1`, [input.assessmentId])).rows[0];
  if (a === undefined) throw new Error(`unknown impact assessment ${input.assessmentId}`);
  if (a.signed) throw new Error("this impact assessment is already signed");
  date.parse(input.periodFrom);
  date.parse(input.periodTo);
  if (input.periodTo < input.periodFrom) throw new Error("the period ends before it starts");
  if (input.affected.trim() === "" || input.conclusion.trim() === "") throw new Error("name the product / lots affected and the conclusion on earlier results");
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Impact assessed — validity of previous results",
    recordType: "eqp.impact_assessment",
    recordId: input.assessmentId,
    recordVersion: 1,
    content: { periodFrom: input.periodFrom, periodTo: input.periodTo, affected: input.affected.trim(), conclusion: input.conclusion.trim(), ncrRef: input.ncrRef?.trim() || null },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `UPDATE eqp.impact_assessment SET period_from = $2, period_to = $3, affected = $4, conclusion = $5, ncr_ref = $6, assessed_by = $7, signature_id = $8, assessed_at = now() WHERE id = $1`,
    [input.assessmentId, input.periodFrom, input.periodTo, input.affected.trim(), input.conclusion.trim(), input.ncrRef?.trim() || null, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "eqp.impact.assessed", recordType: "eqp.equipment", recordId: a.equipment_id, after: { assessmentId: input.assessmentId, conclusion: input.conclusion.trim(), ncrRef: input.ncrRef?.trim() || null } });
  return { ok: true };
}

export type EquipmentAction = "remove" | "return" | "retire";

/** Takes equipment out of service (reason), returns it (signed, gated) or retires it (reason) (EQP-REQ-007). */
export async function actOnEquipment(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { equipmentId: string; action: EquipmentAction; reason?: string; signature?: { credentials: Credentials } },
): Promise<{ ok: true; status: EquipmentState } | { ok: false; code: RefusalCode; message: string }> {
  const e = await getEquipment(client, input.equipmentId);
  const r = await move(client, deps, e, input.action, { ...(input.reason === undefined ? {} : { reason: input.reason }), ...(input.signature === undefined ? {} : { signature: input.signature }) });
  return r.ok ? { ok: true, status: r.instance.state as EquipmentState } : { ok: false, code: r.code, message: reasonsOf(r) };
}

export type UsableStatus = "usable" | "calibration_overdue" | "out_of_service" | "retired";

/**
 * Whether equipment may be used on a date (EQP-REQ-007): in service and, if it has a calibration interval, not past
 * its calibration due date. For other modules (e.g. a production gate) through the app.
 */
export async function equipmentStatus(client: pg.ClientBase, input: { equipmentId: string; on?: string }): Promise<UsableStatus> {
  const e = await getEquipment(client, input.equipmentId);
  if (e.status !== "in_service") return e.status;
  const on = input.on ?? (await today(client));
  return e.calibrationDue !== null && e.calibrationDue < on ? "calibration_overdue" : "usable";
}

export interface EquipmentListItem {
  equipmentId: string;
  number: string;
  name: string;
  kind: EquipmentView["kind"];
  location: string;
  responsibleName: string;
  status: EquipmentState;
  calibrationDue: string | null;
  maintenanceDue: string | null;
  /** Colour status for the register: ok, due_soon (within the largest reminder day), overdue, out_of_service, retired. */
  flag: "ok" | "due_soon" | "overdue" | "out_of_service" | "retired";
  openAssessments: number;
}

/** The equipment register with a colour flag per item (EQP-REQ-003, 008). */
export async function listEquipment(client: pg.ClientBase): Promise<EquipmentListItem[]> {
  const { reminderDays } = await settings(client);
  const soon = Math.max(...reminderDays);
  const { rows } = await client.query<EquipmentListItem>(
    `SELECT e.id AS "equipmentId", e.number, e.name, e.kind, e.location, u.display_name AS "responsibleName", e.status,
            to_char(e.calibration_due, 'YYYY-MM-DD') AS "calibrationDue", to_char(e.maintenance_due, 'YYYY-MM-DD') AS "maintenanceDue",
            CASE WHEN e.status = 'retired' THEN 'retired' WHEN e.status = 'out_of_service' THEN 'out_of_service'
                 WHEN LEAST(e.calibration_due, e.maintenance_due) < current_date THEN 'overdue'
                 WHEN LEAST(e.calibration_due, e.maintenance_due) <= current_date + $1::int THEN 'due_soon' ELSE 'ok' END AS flag,
            (SELECT count(*)::int FROM eqp.impact_assessment a WHERE a.equipment_id = e.id AND a.signature_id IS NULL) AS "openAssessments"
       FROM eqp.equipment e JOIN kernel.app_user u ON u.id = e.responsible_user_id ORDER BY e.number`,
    [soon],
  );
  return rows;
}

/** History of one piece of equipment: its audit events and its workflow's (EQP-REQ-008). */
export async function equipmentHistory(client: pg.ClientBase, equipmentId: string): Promise<{ at: Date; actorName: string | null; action: string; reason: string | null }[]> {
  const e = await getEquipment(client, equipmentId);
  const { rows } = await client.query<{ at: Date; actorName: string | null; action: string; reason: string | null }>(
    `SELECT ev.occurred_at AS at, u.display_name AS "actorName", ev.action, ev.reason
       FROM kernel.audit_event ev LEFT JOIN kernel.app_user u ON u.id = ev.actor_user_id
      WHERE ev.record_id IN ($1, $2) ORDER BY ev.seq`,
    [e.equipmentId, e.workflowInstanceId],
  );
  return rows;
}

/** EQP's interlock (EQP-REQ-007): return to service needs a valid calibration and no open impact assessment. Mandatory. */
export function registerEqpGates(gates: GateRegistry): void {
  gates.register("eqp.equipment.return", {
    id: "eqp.ready_for_service",
    plugin: "eqp",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ overdue: boolean; open: number }>(
        `SELECT COALESCE(e.calibration_due < current_date, false) AS overdue,
                (SELECT count(*)::int FROM eqp.impact_assessment a WHERE a.equipment_id = e.id AND a.signature_id IS NULL) AS open
           FROM eqp.equipment e WHERE e.id = $1`,
        [String(context.equipmentId)],
      );
      const r = rows[0];
      if (r === undefined) return { outcome: "fail", reason: "unknown equipment" };
      if (r.overdue) return { outcome: "fail", reason: "calibration is overdue: record a calibration first" };
      if (r.open > 0) return { outcome: "fail", reason: "sign the open impact assessment first" };
      return { outcome: "pass" };
    },
  });
}
