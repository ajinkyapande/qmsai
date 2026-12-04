import {
  appendAuditEvent,
  completeDueItem,
  nextNumber,
  publishEvent,
  publishWorkflowDefinition,
  scheduleDueItem,
  setPluginEnabled,
  signRecord,
  startWorkflow,
  transition,
  type Credentials,
  type GateRegistry,
  type RefusalCode,
  type TransitionDeps,
} from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { VAL_ITEM_WORKFLOW } from "./workflow";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

/** Stages that must pass, per kind (VAL-REQ-004). */
export const REQUIRED_STAGES = {
  special_process: ["iq", "oq", "pq"],
  sterile_barrier: ["iq", "oq", "pq"],
  sterilization: ["iq", "oq", "pq"],
  software: ["risk_assessment", "software_test"],
} as const;
export type ItemKind = keyof typeof REQUIRED_STAGES;
export type Stage = "iq" | "oq" | "pq" | "risk_assessment" | "software_test";

/** Enables VAL: numbering and reminder days before revalidation (VAL-REQ-001). Needs val.admin. Audited. */
export async function installVal(client: pg.ClientBase, input: { scheme: string; reminderDays: number[] }): Promise<void> {
  await requirePermission(client, "val.admin");
  const days = z.array(z.number().int().min(0)).min(1, "give at least one reminder day").parse(input.reminderDays);
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.scheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.scheme}"`);
  await publishWorkflowDefinition(client, VAL_ITEM_WORKFLOW);
  await setPluginEnabled(client, { plugin: "val", enabled: true });
  await client.query(
    `INSERT INTO val.settings (tenant_id, scheme, reminder_days) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT (tenant_id) DO UPDATE SET scheme = EXCLUDED.scheme, reminder_days = EXCLUDED.reminder_days`,
    [input.scheme, days],
  );
  await appendAuditEvent(client, { action: "val.configured", recordType: "val.settings", recordId: "val", after: { scheme: input.scheme, reminderDays: days } });
}

async function settings(client: pg.ClientBase): Promise<{ scheme: string; reminderDays: number[] }> {
  const s = (await client.query<{ scheme: string; reminderDays: number[] }>(`SELECT scheme, reminder_days AS "reminderDays" FROM val.settings`)).rows[0];
  if (s === undefined) throw new Error("validation is not installed for this tenant");
  return s;
}

const Fields = z.object({
  kind: z.enum(["special_process", "sterile_barrier", "sterilization", "software"]),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  ownerUserId: z.uuid(),
  equipment: z.array(z.string().trim().min(1)).default([]),
  parameters: z.array(z.object({ name: z.string().trim().min(1), range: z.string().trim().min(1) })).default([]),
  intervalMonths: z.number().int().min(1).optional(),
  softwareVersion: z.string().trim().min(1).optional(),
  supplier: z.string().trim().min(1).optional(),
  intendedUse: z.enum(["qms", "production", "measurement"]).optional(),
  riskClass: z.string().trim().min(1).optional(),
});
export type ItemFields = z.input<typeof Fields>;

/** Registers a process or software to validate, not yet validated (VAL-REQ-002). Needs val.manage. Audited. */
export async function registerItem(client: pg.ClientBase, input: ItemFields): Promise<{ itemId: string; number: string }> {
  await requirePermission(client, "val.manage");
  const f = Fields.parse(input);
  const { scheme } = await settings(client);
  if (f.kind === "software" && (f.softwareVersion === undefined || f.intendedUse === undefined || f.riskClass === undefined)) throw new Error("software needs its version, intended use and risk class (4.1.6)");
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [f.ownerUserId])).rowCount === 0) throw new Error("the owner must be an active user");
  const number = await nextNumber(client, scheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "val.item", recordType: "val.item", recordId: id });
  await client.query(
    `INSERT INTO val.item (tenant_id, id, number, kind, name, description, owner_user_id, equipment, parameters, interval_months, software_version, supplier, intended_use, risk_class, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [id, number, f.kind, f.name, f.description, f.ownerUserId, f.equipment, JSON.stringify(f.parameters), f.intervalMonths ?? null, f.softwareVersion ?? null, f.supplier ?? null, f.intendedUse ?? null, f.riskClass ?? null, wf.id],
  );
  await appendAuditEvent(client, { action: "val.item.registered", recordType: "val.item", recordId: id, after: { number, ...f } });
  return { itemId: id, number };
}

export type ItemStatus = "not_validated" | "validated" | "revalidation_required" | "retired";

export interface ItemView {
  itemId: string;
  number: string;
  kind: ItemKind;
  name: string;
  description: string;
  ownerUserId: string;
  ownerName: string;
  equipment: string[];
  parameters: { name: string; range: string }[];
  intervalMonths: number | null;
  softwareVersion: string | null;
  supplier: string | null;
  intendedUse: "qms" | "production" | "measurement" | null;
  riskClass: string | null;
  status: ItemStatus;
  cycle: number;
  validatedAt: Date | null;
  revalidationDue: string | null;
  workflowInstanceId: string;
  stages: { stageId: string; cycle: number; stage: Stage; protocolRef: string; reportRef: string; performedOn: string; passed: boolean; summary: string; recordedByName: string }[];
  missingStages: Stage[];
}

/** One item with all its stage records and the stages still missing in the current cycle. */
export async function getItem(client: pg.ClientBase, itemId: string): Promise<ItemView> {
  const { rows } = await client.query<Omit<ItemView, "stages" | "missingStages">>(
    `SELECT i.id AS "itemId", i.number, i.kind, i.name, i.description, i.owner_user_id AS "ownerUserId", u.display_name AS "ownerName", i.equipment, i.parameters,
            i.interval_months AS "intervalMonths", i.software_version AS "softwareVersion", i.supplier, i.intended_use AS "intendedUse", i.risk_class AS "riskClass",
            i.status, i.cycle, i.validated_at AS "validatedAt", to_char(i.revalidation_due, 'YYYY-MM-DD') AS "revalidationDue", i.workflow_instance_id AS "workflowInstanceId"
       FROM val.item i JOIN kernel.app_user u ON u.id = i.owner_user_id WHERE i.id = $1`,
    [itemId],
  );
  const i = rows[0];
  if (i === undefined) throw new Error(`unknown validated item ${itemId}`);
  const stages = await client.query<ItemView["stages"][number]>(
    `SELECT s.id AS "stageId", s.cycle, s.stage, s.protocol_ref AS "protocolRef", s.report_ref AS "reportRef", to_char(s.performed_on, 'YYYY-MM-DD') AS "performedOn",
            s.passed, s.summary, u.display_name AS "recordedByName"
       FROM val.stage s JOIN kernel.app_user u ON u.id = s.recorded_by WHERE s.item_id = $1 ORDER BY s.cycle DESC, s.recorded_at`,
    [itemId],
  );
  // The latest record of each stage in the current cycle counts.
  const latest = new Map<string, boolean>();
  for (const s of stages.rows.filter((x) => x.cycle === i.cycle)) latest.set(s.stage, s.passed);
  const missingStages = (REQUIRED_STAGES[i.kind] as readonly Stage[]).filter((s) => latest.get(s) !== true);
  return { ...i, stages: stages.rows, missingStages };
}

export type SignedResult<T> = ({ ok: true } & T) | { ok: false; code: RefusalCode | "signature_rejected"; message: string };

/** Records a signed stage in the current cycle (VAL-REQ-003). Needs val.execute. Append-only, audited. */
export async function recordStage(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { itemId: string; stage: Stage; protocolRef: string; reportRef: string; performedOn: string; passed: boolean; summary: string; credentials: Credentials },
): Promise<SignedResult<{ stageId: string }>> {
  const userId = await requirePermission(client, "val.execute");
  const i = await getItem(client, input.itemId);
  if (i.status === "retired") throw new Error("a retired item is not validated");
  if (i.status === "validated") throw new Error("the item is validated: trigger revalidation first");
  if (!(REQUIRED_STAGES[i.kind] as readonly string[]).includes(input.stage)) throw new Error(`stage ${input.stage} does not apply to ${i.kind.replace("_", " ")}`);
  date.parse(input.performedOn);
  if (input.protocolRef.trim() === "" || input.reportRef.trim() === "" || input.summary.trim() === "") throw new Error("give the protocol and report references and a summary");
  const signed = await signRecord(client, deps.verifier, {
    credentials: input.credentials,
    meaning: `Validation stage recorded — ${input.stage.toUpperCase()}`,
    recordType: "val.stage",
    recordId: i.itemId,
    recordVersion: i.cycle,
    content: { number: i.number, cycle: i.cycle, stage: input.stage, protocolRef: input.protocolRef.trim(), reportRef: input.reportRef.trim(), performedOn: input.performedOn, passed: input.passed, summary: input.summary.trim() },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO val.stage (tenant_id, item_id, cycle, stage, protocol_ref, report_ref, performed_on, passed, summary, recorded_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [i.itemId, i.cycle, input.stage, input.protocolRef.trim(), input.reportRef.trim(), input.performedOn, input.passed, input.summary.trim(), userId, signed.signatureId],
  );
  const stageId = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "val.stage.recorded", recordType: "val.item", recordId: i.itemId, after: { stageId, cycle: i.cycle, stage: input.stage, passed: input.passed } });
  return { ok: true, stageId };
}

const reasonsOf = (r: { gateResults?: { checks: { outcome: string; reason: string | null }[] }[]; message: string }) => {
  const reasons = (r.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((x): x is string => Boolean(x));
  return reasons.length > 0 ? reasons.join("; ") : r.message;
};

async function move(client: pg.ClientBase, deps: TransitionDeps, i: ItemView, action: string, extra: { reason?: string; signature?: { credentials: Credentials } }) {
  const result = await transition(client, deps, {
    instanceId: i.workflowInstanceId,
    action,
    ...extra,
    content: { number: i.number, name: i.name, cycle: i.cycle, softwareVersion: i.softwareVersion, stages: i.stages.filter((s) => s.cycle === i.cycle).map((s) => ({ stage: s.stage, passed: s.passed, reportRef: s.reportRef })) },
    recordVersion: i.cycle,
    gateContext: { itemId: i.itemId },
  });
  if (!result.ok) return { ok: false as const, code: result.code, message: reasonsOf(result) };
  const status = result.instance.state as ItemStatus;
  await publishEvent(client, { type: "val.item.status_changed", version: 1, payload: { itemId: i.itemId, number: i.number, from: i.status, to: status } });
  return { ok: true as const, status };
}

async function reschedule(client: pg.ClientBase, i: ItemView, due: string | null): Promise<void> {
  await completeDueItem(client, { kind: "val.revalidation_due", recordType: "val.item", recordId: i.itemId, status: "cancelled" });
  if (due === null) return;
  const { reminderDays } = await settings(client);
  await scheduleDueItem(client, {
    kind: "val.revalidation_due",
    recordType: "val.item",
    recordId: i.itemId,
    title: `Revalidation due: ${i.number} ${i.name}`,
    link: `/validation/${i.itemId}`,
    dueAt: new Date(`${due}T00:00:00Z`),
    reminderDays,
    assigneeUserId: i.ownerUserId,
  });
}

/**
 * QA approves the validation (VAL-REQ-004), signed and gated on passing required stages in the current cycle. The next
 * revalidation is due after the interval, with reminders to the owner.
 */
export async function approveValidation(client: pg.ClientBase, deps: TransitionDeps, input: { itemId: string; credentials: Credentials }): Promise<SignedResult<{ revalidationDue: string | null }>> {
  const i = await getItem(client, input.itemId);
  const r = await move(client, deps, i, "approve", { signature: { credentials: input.credentials } });
  if (!r.ok) return r;
  const due = i.intervalMonths === null ? null : ((await client.query<{ d: string }>(`SELECT to_char(current_date + make_interval(months => $1), 'YYYY-MM-DD') AS d`, [i.intervalMonths])).rows[0]?.d as string);
  await client.query(`UPDATE val.item SET status = 'validated', validated_at = now(), revalidation_due = $2 WHERE id = $1`, [i.itemId, due]);
  await reschedule(client, i, due);
  return { ok: true, revalidationDue: due };
}

/** Triggers revalidation with a reason (VAL-REQ-005): a new cycle starts. Needs val.execute. */
export async function triggerRevalidation(client: pg.ClientBase, deps: TransitionDeps, input: { itemId: string; reason: string }): Promise<{ ok: true; cycle: number } | { ok: false; code: RefusalCode; message: string }> {
  const i = await getItem(client, input.itemId);
  const r = await move(client, deps, i, "revalidate", { reason: input.reason });
  if (!r.ok) return r;
  await client.query(`UPDATE val.item SET status = 'revalidation_required', cycle = cycle + 1 WHERE id = $1`, [i.itemId]);
  await completeDueItem(client, { kind: "val.revalidation_due", recordType: "val.item", recordId: i.itemId });
  return { ok: true, cycle: i.cycle + 1 };
}

/**
 * Records a new software version (VAL-REQ-005); a validated item then needs revalidation automatically. Needs
 * val.execute. Audited.
 */
export async function changeSoftwareVersion(client: pg.ClientBase, deps: TransitionDeps, input: { itemId: string; version: string; reason: string }): Promise<{ revalidationTriggered: boolean }> {
  await requirePermission(client, "val.execute");
  const i = await getItem(client, input.itemId);
  if (i.kind !== "software") throw new Error("only software has a version");
  const version = input.version.trim();
  if (version === "" || version === i.softwareVersion) throw new Error("give the new version");
  if (input.reason.trim() === "") throw new Error("a reason is required");
  await client.query(`UPDATE val.item SET software_version = $2 WHERE id = $1`, [i.itemId, version]);
  await appendAuditEvent(client, { action: "val.software.version_changed", recordType: "val.item", recordId: i.itemId, reason: input.reason.trim(), before: { version: i.softwareVersion }, after: { version } });
  if (i.status !== "validated") return { revalidationTriggered: false };
  await triggerRevalidation(client, deps, { itemId: i.itemId, reason: `Software version changed from ${i.softwareVersion} to ${version}: ${input.reason.trim()}` });
  return { revalidationTriggered: true };
}

/** Retires an item with a reason (VAL-REQ-007). Needs val.manage. */
export async function retireItem(client: pg.ClientBase, deps: TransitionDeps, input: { itemId: string; reason: string }): Promise<{ ok: true } | { ok: false; code: RefusalCode; message: string }> {
  const i = await getItem(client, input.itemId);
  const r = await move(client, deps, i, "retire", { reason: input.reason });
  if (!r.ok) return r;
  await client.query(`UPDATE val.item SET status = 'retired' WHERE id = $1`, [i.itemId]);
  await completeDueItem(client, { kind: "val.revalidation_due", recordType: "val.item", recordId: i.itemId, status: "cancelled" });
  return { ok: true };
}

export type ValidationState = "validated" | "revalidation_due" | "revalidation_required" | "not_validated" | "retired";

/** Whether an item is validated on a date (VAL-REQ-006): for other modules, e.g. a batch-release gate. */
export async function validationStatus(client: pg.ClientBase, input: { itemId: string; on?: string }): Promise<ValidationState> {
  const i = await getItem(client, input.itemId);
  if (i.status !== "validated") return i.status;
  const on = input.on ?? ((await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]?.d as string);
  return i.revalidationDue !== null && i.revalidationDue < on ? "revalidation_due" : "validated";
}

export interface ItemListItem {
  itemId: string;
  number: string;
  kind: ItemKind;
  name: string;
  ownerName: string;
  softwareVersion: string | null;
  status: ItemStatus;
  revalidationDue: string | null;
  flag: "validated" | "due_soon" | "overdue" | "revalidation_required" | "not_validated" | "retired";
}

/** The validation register with a flag per item (VAL-REQ-006, 008), optionally of one kind. */
export async function listItems(client: pg.ClientBase, input: { kind?: ItemKind } = {}): Promise<ItemListItem[]> {
  const { reminderDays } = await settings(client);
  const { rows } = await client.query<ItemListItem>(
    `SELECT i.id AS "itemId", i.number, i.kind, i.name, u.display_name AS "ownerName", i.software_version AS "softwareVersion", i.status,
            to_char(i.revalidation_due, 'YYYY-MM-DD') AS "revalidationDue",
            CASE WHEN i.status <> 'validated' THEN i.status
                 WHEN i.revalidation_due < current_date THEN 'overdue'
                 WHEN i.revalidation_due <= current_date + $2::int THEN 'due_soon' ELSE 'validated' END AS flag
       FROM val.item i JOIN kernel.app_user u ON u.id = i.owner_user_id
      WHERE ($1::text IS NULL OR i.kind = $1) ORDER BY i.number`,
    [input.kind ?? null, Math.max(...reminderDays)],
  );
  return rows;
}

/** History of one item: its audit events and its workflow's (VAL-REQ-008). */
export async function itemHistory(client: pg.ClientBase, itemId: string): Promise<{ at: Date; actorName: string | null; action: string; reason: string | null }[]> {
  const i = await getItem(client, itemId);
  const { rows } = await client.query<{ at: Date; actorName: string | null; action: string; reason: string | null }>(
    `SELECT e.occurred_at AS at, u.display_name AS "actorName", e.action, e.reason
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id WHERE e.record_id IN ($1, $2) ORDER BY e.seq`,
    [i.itemId, i.workflowInstanceId],
  );
  return rows;
}

/** VAL's interlock (VAL-REQ-004): approval needs every required stage passed in the current cycle. Mandatory. */
export function registerValGates(gates: GateRegistry): void {
  gates.register("val.item.approve", {
    id: "val.required_stages_passed",
    plugin: "val",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ kind: ItemKind; cycle: number }>(`SELECT kind, cycle FROM val.item WHERE id = $1`, [String(context.itemId)]);
      const i = rows[0];
      if (i === undefined) return { outcome: "fail", reason: "unknown item" };
      const passed = await client.query<{ stage: string; passed: boolean }>(
        `SELECT DISTINCT ON (stage) stage, passed FROM val.stage WHERE item_id = $1 AND cycle = $2 ORDER BY stage, recorded_at DESC`,
        [String(context.itemId), i.cycle],
      );
      const ok = new Set(passed.rows.filter((r) => r.passed).map((r) => r.stage));
      const missing = (REQUIRED_STAGES[i.kind] as readonly string[]).filter((s) => !ok.has(s));
      return missing.length === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `stages without a passing record: ${missing.map((s) => (s === "iq" || s === "oq" || s === "pq" ? s.toUpperCase() : s.replace("_", " "))).join(", ")}` };
    },
  });
}
