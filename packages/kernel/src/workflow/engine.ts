import type pg from "pg";
import { appendAuditEvent } from "../audit/append";
import { completeDueItem, scheduleDueItem } from "../due/due-items";
import { signRecord, type Credentials, type CredentialVerifier } from "../esign/signature";
import { publishEvent } from "../events/outbox";
import type { GateRegistry, GateResult } from "../gates/registry";
import { hasPermission } from "../identity/users";
import type { WorkflowDefinition, WorkflowState } from "./definition";

const DAY_MS = 86_400_000;
const DUE_KIND = "workflow.state";

export interface WorkflowInstance {
  id: string;
  workflowKey: string;
  workflowVersion: number;
  recordType: string;
  recordId: string;
  state: string;
  /** Increases by one with every transition (optimistic concurrency). */
  version: number;
}

export interface TransitionDeps {
  gates: GateRegistry;
  verifier: CredentialVerifier;
}

export interface TransitionInput {
  instanceId: string;
  action: string;
  reason?: string;
  /** The instance version the caller saw; a different current version is refused. */
  expectedVersion?: number;
  signature?: { credentials: Credentials; reason?: string };
  /** Content being signed; defaults to a description of the transition. */
  content?: unknown;
  /** Domain record version stored with the signature; defaults to the instance version. */
  recordVersion?: number;
  gateContext?: Record<string, unknown>;
}

export type RefusalCode =
  | "stale_version"
  | "closed"
  | "not_allowed"
  | "no_user"
  | "permission_denied"
  | "sod_violation"
  | "reason_required"
  | "signature_required"
  | "gate_failed"
  | "signature_rejected";

export type TransitionResult =
  | { ok: true; instance: WorkflowInstance; stepSeq: number; signatureId: string | null; gateEvaluationIds: string[] }
  | { ok: false; code: RefusalCode; message: string; gateResults?: GateResult[] };

interface InstanceRow {
  id: string;
  workflow_key: string;
  workflow_version: number;
  record_type: string;
  record_id: string;
  state: string;
  version: number;
}

const toInstance = (r: InstanceRow): WorkflowInstance => ({
  id: r.id,
  workflowKey: r.workflow_key,
  workflowVersion: r.workflow_version,
  recordType: r.record_type,
  recordId: r.record_id,
  state: r.state,
  version: r.version,
});

async function loadDefinition(client: pg.ClientBase, key: string, version: number): Promise<WorkflowDefinition> {
  const { rows } = await client.query<{ definition: WorkflowDefinition }>(
    `SELECT definition FROM kernel.workflow_definition WHERE key = $1 AND version = $2`,
    [key, version],
  );
  return (rows as [{ definition: WorkflowDefinition }])[0].definition;
}

/**
 * Keeps the instance's due item in line with its current state (KER-REQ-178): closes the previous
 * state's item and schedules one if the current state defines a due period.
 */
async function syncDueItem(client: pg.ClientBase, instance: WorkflowInstance, def: WorkflowDefinition): Promise<void> {
  await completeDueItem(client, { kind: DUE_KIND, recordType: "kernel.workflow_instance", recordId: instance.id });
  const due = (def.states.find((s) => s.key === instance.state) as WorkflowState).due;
  if (due === undefined) return;
  const { rows } = await client.query<{ now: Date }>(`SELECT now() AS now`);
  const dueAt = new Date((rows as [{ now: Date }])[0].now.getTime() + due.inDays * DAY_MS);
  await scheduleDueItem(client, {
    kind: DUE_KIND,
    recordType: "kernel.workflow_instance",
    recordId: instance.id,
    title: `${instance.workflowKey}: ${instance.recordType} ${instance.recordId} is ${instance.state}`,
    link: `/workflow/${instance.id}`,
    dueAt,
    reminderDays: due.reminderDays,
    assigneePermission: due.assigneePermission,
    escalateAt: due.escalateAfterDays === undefined ? undefined : new Date(dueAt.getTime() + due.escalateAfterDays * DAY_MS),
    escalateToPermission: due.escalateToPermission,
  });
}

/** Starts a workflow for a record on the latest published version of the definition (KER-REQ-151). */
export async function startWorkflow(
  client: pg.ClientBase,
  input: { workflowKey: string; recordType: string; recordId: string; startAt?: { state: string; reason: string } },
): Promise<WorkflowInstance> {
  const latest = await client.query<{ version: number; definition: WorkflowDefinition }>(
    `SELECT version, definition FROM kernel.workflow_definition WHERE key = $1 ORDER BY version DESC LIMIT 1`,
    [input.workflowKey],
  );
  const def = latest.rows[0];
  if (def === undefined) throw new Error(`unknown workflow "${input.workflowKey}"`);
  // KER-REQ-162: migrated records (e.g. legacy approved documents) start in a declared state, with a reason.
  const startState = input.startAt?.state ?? def.definition.initial;
  if (!def.definition.states.some((st) => st.key === startState)) throw new Error(`unknown state "${startState}"`);
  if (input.startAt !== undefined && input.startAt.reason.trim() === "") throw new Error("a reason is required to start in another state");
  const existing = await client.query(`SELECT 1 FROM kernel.workflow_instance WHERE record_type = $1 AND record_id = $2`, [
    input.recordType,
    input.recordId,
  ]);
  if (existing.rowCount !== 0) throw new Error(`record ${input.recordType} ${input.recordId} already has a workflow`);

  const { rows } = await client.query<InstanceRow>(
    `INSERT INTO kernel.workflow_instance (tenant_id, workflow_key, workflow_version, record_type, record_id, state)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5) RETURNING *`,
    [input.workflowKey, def.version, input.recordType, input.recordId, startState],
  );
  const instance = toInstance((rows as [InstanceRow])[0]);
  await syncDueItem(client, instance, def.definition);
  await appendAuditEvent(client, {
    action: "kernel.workflow.started",
    recordType: "kernel.workflow_instance",
    recordId: instance.id,
    after: {
      workflowKey: instance.workflowKey,
      workflowVersion: instance.workflowVersion,
      state: instance.state,
      ...(input.startAt === undefined ? {} : { startedAt: input.startAt.state, reason: input.startAt.reason.trim() }),
    },
  });
  await publishEvent(client, {
    type: "kernel.workflow.started",
    version: 1,
    payload: { instanceId: instance.id, workflowKey: instance.workflowKey, recordType: instance.recordType, recordId: instance.recordId },
  });
  return instance;
}

/** Reads a workflow instance of the current tenant. */
export async function getWorkflowInstance(client: pg.ClientBase, instanceId: string): Promise<WorkflowInstance> {
  const { rows } = await client.query<InstanceRow>(`SELECT * FROM kernel.workflow_instance WHERE id = $1`, [instanceId]);
  const row = rows[0];
  if (row === undefined) throw new Error(`unknown workflow instance ${instanceId}`);
  return toInstance(row);
}

/**
 * Performs an action on a workflow instance (KER-REQ-152..160). Must run inside withTenant with the
 * acting user set. Refusals change nothing except the audit trail (and stored gate evaluations) and
 * are returned, not thrown, so the caller can commit that evidence.
 */
export async function transition(client: pg.ClientBase, deps: TransitionDeps, input: TransitionInput): Promise<TransitionResult> {
  // Row lock: transitions on one instance are serialised (KER-REQ-159).
  const { rows } = await client.query<InstanceRow>(`SELECT * FROM kernel.workflow_instance WHERE id = $1 FOR UPDATE`, [
    input.instanceId,
  ]);
  const row = rows[0];
  if (row === undefined) throw new Error(`unknown workflow instance ${input.instanceId}`);
  const instance = toInstance(row);
  const def = await loadDefinition(client, instance.workflowKey, instance.workflowVersion);
  const user = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const userId = (user.rows as [{ id: string | null }])[0].id;

  const refuse = async (code: RefusalCode, message: string, gateResults?: GateResult[]): Promise<TransitionResult> => {
    await appendAuditEvent(client, {
      action: "kernel.workflow.refused",
      recordType: "kernel.workflow_instance",
      recordId: instance.id,
      reason: code,
      after: { action: input.action, state: instance.state, message },
    });
    return gateResults === undefined ? { ok: false, code, message } : { ok: false, code, message, gateResults };
  };

  if (input.expectedVersion !== undefined && input.expectedVersion !== instance.version) {
    return refuse("stale_version", `instance is at version ${instance.version}, not ${input.expectedVersion}`);
  }
  const finals = new Set(def.states.filter((s) => s.final === true).map((s) => s.key));
  if (finals.has(instance.state)) return refuse("closed", `record is closed (state "${instance.state}")`);
  const t = def.transitions.find((tr) => tr.action === input.action && tr.from.includes(instance.state));
  if (t === undefined) return refuse("not_allowed", `action "${input.action}" is not allowed in state "${instance.state}"`);
  if (userId === null) return refuse("no_user", "no signed-in user");
  if (!(await hasPermission(client, userId, t.permission))) {
    return refuse("permission_denied", `missing permission ${t.permission}`);
  }
  const forbidden = t.sod?.notSameUserAs ?? [];
  const earlier = await client.query(
    `SELECT 1 FROM kernel.workflow_step WHERE instance_id = $1 AND actor_user_id = $2 AND action = ANY($3)`,
    [instance.id, userId, forbidden],
  );
  if (earlier.rowCount !== 0) {
    return refuse("sod_violation", `segregation of duties: the same user may not ${t.action} after ${forbidden.join(" or ")}`);
  }
  const reason = input.reason?.trim() ?? "";
  if (t.reasonRequired === true && reason === "") return refuse("reason_required", `action "${t.action}" needs a reason`);
  const meaning = t.signature?.meaning;
  if (meaning !== undefined && input.signature === undefined) {
    return refuse("signature_required", `action "${t.action}" needs an e-signature ("${meaning}")`);
  }

  const gateResults: GateResult[] = [];
  for (const gate of t.gates ?? []) {
    gateResults.push(
      await deps.gates.evaluate(client, gate, {
        ...input.gateContext,
        instanceId: instance.id,
        recordType: instance.recordType,
        recordId: instance.recordId,
        action: t.action,
      }),
    );
  }
  const failed = gateResults.filter((r) => r.outcome === "fail").map((r) => r.gate);
  if (failed.length > 0) return refuse("gate_failed", `gate failed: ${failed.join(", ")}`, gateResults);

  let signatureId: string | null = null;
  if (meaning !== undefined) {
    const given = input.signature as { credentials: Credentials; reason?: string };
    const signed = await signRecord(client, deps.verifier, {
      credentials: given.credentials,
      meaning,
      ...(given.reason !== undefined ? { reason: given.reason } : {}),
      recordType: instance.recordType,
      recordId: instance.recordId,
      recordVersion: input.recordVersion ?? instance.version,
      content: input.content ?? { recordType: instance.recordType, recordId: instance.recordId, action: t.action, to: t.to },
    });
    if (!signed.ok) return refuse("signature_rejected", `e-signature rejected: ${signed.reason}`);
    signatureId = signed.signatureId;
  }

  const updated = await client.query<InstanceRow>(
    `UPDATE kernel.workflow_instance SET state = $2, version = version + 1, updated_at = now() WHERE id = $1 RETURNING *`,
    [instance.id, t.to],
  );
  const moved = toInstance((updated.rows as [InstanceRow])[0]);
  await syncDueItem(client, moved, def);
  const stepSeq = instance.version;
  const gateEvaluationIds = gateResults.map((r) => r.evaluationId);
  await client.query(
    `INSERT INTO kernel.workflow_step (tenant_id, instance_id, seq, action, from_state, to_state, actor_user_id,
                                       signature_id, gate_evaluation_ids, reason)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [instance.id, stepSeq, t.action, instance.state, t.to, userId, signatureId, gateEvaluationIds, reason === "" ? null : reason],
  );
  await appendAuditEvent(client, {
    action: "kernel.workflow.transitioned",
    recordType: "kernel.workflow_instance",
    recordId: instance.id,
    recordVersion: instance.version + 1,
    before: { state: instance.state },
    after: { state: t.to, action: t.action, signatureId },
    ...(reason === "" ? {} : { reason }),
  });
  const payload = {
    instanceId: instance.id,
    workflowKey: instance.workflowKey,
    recordType: instance.recordType,
    recordId: instance.recordId,
    action: t.action,
    from: instance.state,
    to: t.to,
  };
  await publishEvent(client, { type: "kernel.workflow.transitioned", version: 1, payload });
  if (t.event !== undefined) await publishEvent(client, { type: t.event.type, version: t.event.version, payload });

  return {
    ok: true,
    instance: moved,
    stepSeq,
    signatureId,
    gateEvaluationIds,
  };
}
