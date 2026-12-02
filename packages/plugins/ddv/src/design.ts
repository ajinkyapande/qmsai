import {
  appendAuditEvent,
  nextNumber,
  publishEvent,
  publishWorkflowDefinition,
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
import { DDV_PROJECT_WORKFLOW } from "./workflow";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");
const text = z.string().trim().min(1);

/** Enables DDV with the numbering scheme for projects (DDV-REQ-001). Needs ddv.admin. Audited. */
export async function installDdv(client: pg.ClientBase, input: { scheme: string }): Promise<void> {
  await requirePermission(client, "ddv.admin");
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.scheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.scheme}"`);
  await publishWorkflowDefinition(client, DDV_PROJECT_WORKFLOW);
  await setPluginEnabled(client, { plugin: "ddv", enabled: true });
  await client.query(`INSERT INTO ddv.settings (tenant_id, scheme) VALUES (kernel.current_tenant_id(), $1) ON CONFLICT (tenant_id) DO UPDATE SET scheme = EXCLUDED.scheme`, [input.scheme]);
  await appendAuditEvent(client, { action: "ddv.configured", recordType: "ddv.settings", recordId: "ddv", after: { scheme: input.scheme } });
}

const Plan = z.object({
  stages: z.array(z.object({ name: text, reviewPoint: z.boolean() })).min(1, "the plan needs at least one stage"),
  responsibilities: text,
  resources: text,
  notes: z.string().trim().optional(),
});
const ProjectFields = z.object({ name: text, intendedUse: text, managerUserId: z.uuid(), plan: Plan, riskFileRef: text.optional() });
export type ProjectFields = z.input<typeof ProjectFields>;

/** Creates a design project in planning with its design plan (DDV-REQ-002). Needs ddv.manage. Audited. */
export async function createProject(client: pg.ClientBase, input: ProjectFields): Promise<{ projectId: string; number: string }> {
  await requirePermission(client, "ddv.manage");
  const f = ProjectFields.parse(input);
  const names = f.plan.stages.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new Error("stage names must be different");
  const scheme = (await client.query<{ scheme: string }>(`SELECT scheme FROM ddv.settings`)).rows[0]?.scheme;
  if (scheme === undefined) throw new Error("design control is not installed for this tenant");
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [f.managerUserId])).rowCount === 0) throw new Error("the project manager must be an active user");
  const number = await nextNumber(client, scheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "ddv.project", recordType: "ddv.project", recordId: id });
  await client.query(
    `INSERT INTO ddv.project (tenant_id, id, number, name, intended_use, manager_user_id, plan, risk_file_ref, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, number, f.name, f.intendedUse, f.managerUserId, JSON.stringify(f.plan), f.riskFileRef ?? null, wf.id],
  );
  await appendAuditEvent(client, { action: "ddv.project.created", recordType: "ddv.project", recordId: id, after: { number, ...f } });
  return { projectId: id, number };
}

export type ProjectStatus = "planning" | "development" | "completed" | "cancelled";
export type InputKind = "functional" | "regulatory" | "standard" | "risk" | "earlier_design" | "other";
export type ItemStatus = "draft" | "approved" | "superseded";

export interface ProjectView {
  projectId: string;
  number: string;
  name: string;
  intendedUse: string;
  managerName: string;
  plan: z.infer<typeof Plan>;
  riskFileRef: string | null;
  status: ProjectStatus;
  workflowInstanceId: string;
  inputs: { inputId: string; ref: string; kind: InputKind; requirement: string; source: string; status: ItemStatus; supersedesRef: string | null; supersedeReason: string | null; outputRefs: string[]; verification: { passed: boolean; reportRef: string; performedOn: string } | null }[];
  outputs: { outputId: string; ref: string; description: string; documentRef: string; acceptanceCriteria: string; status: ItemStatus; supersedeReason: string | null; covers: string[] }[];
  reviews: { stage: string; participants: string[]; findings: string; decision: "proceed" | "actions_required"; recordedByName: string; recordedAt: Date }[];
  verifications: { inputRef: string; method: string; criteria: string; sampleRationale: string; protocolRef: string; reportRef: string; performedOn: string; passed: boolean; summary: string; recordedByName: string }[];
  validations: { representativeProduct: string; rationale: string; evaluationRef: string | null; reportRef: string; performedOn: string; passed: boolean; summary: string; recordedByName: string }[];
  transfers: { item: string; passed: boolean; notes: string; recordedByName: string; recordedAt: Date }[];
  changes: { changeId: string; seq: number; description: string; significance: string; effectDelivered: string; effectRisk: string; needsVerification: boolean; needsValidation: boolean; changeRef: string | null; status: "proposed" | "approved" | "rejected"; decisionReason: string | null; decidedByName: string | null }[];
}

/** The design file of a project (DDV-REQ-012, 7.3.10): plan and every record with its signer. */
export async function getProject(client: pg.ClientBase, projectId: string): Promise<ProjectView> {
  const p = (
    await client.query<Pick<ProjectView, "projectId" | "number" | "name" | "intendedUse" | "managerName" | "plan" | "riskFileRef" | "status" | "workflowInstanceId">>(
      `SELECT p.id AS "projectId", p.number, p.name, p.intended_use AS "intendedUse", u.display_name AS "managerName", p.plan, p.risk_file_ref AS "riskFileRef", p.status, p.workflow_instance_id AS "workflowInstanceId"
         FROM ddv.project p JOIN kernel.app_user u ON u.id = p.manager_user_id WHERE p.id = $1`,
      [projectId],
    )
  ).rows[0];
  if (p === undefined) throw new Error(`unknown design project ${projectId}`);
  const q = <T extends pg.QueryResultRow>(sql: string) => client.query<T>(sql, [projectId]).then((r) => r.rows);
  const inputs = await q<ProjectView["inputs"][number]>(
    `SELECT i.id AS "inputId", i.ref, i.kind, i.requirement, i.source, i.status, s.ref AS "supersedesRef", i.supersede_reason AS "supersedeReason",
            COALESCE((SELECT array_agg(o.ref ORDER BY o.ref) FROM ddv.output_input oi JOIN ddv.output o ON o.id = oi.output_id WHERE oi.input_id = i.id AND o.status = 'approved'), '{}') AS "outputRefs",
            (SELECT json_build_object('passed', v.passed, 'reportRef', v.report_ref, 'performedOn', to_char(v.performed_on, 'YYYY-MM-DD')) FROM ddv.verification v WHERE v.input_id = i.id ORDER BY v.recorded_at DESC LIMIT 1) AS verification
       FROM ddv.input i LEFT JOIN ddv.input s ON s.id = i.supersedes WHERE i.project_id = $1 ORDER BY i.created_at`,
  );
  const outputs = await q<ProjectView["outputs"][number]>(
    `SELECT o.id AS "outputId", o.ref, o.description, o.document_ref AS "documentRef", o.acceptance_criteria AS "acceptanceCriteria", o.status, o.supersede_reason AS "supersedeReason",
            COALESCE((SELECT array_agg(i.ref ORDER BY i.ref) FROM ddv.output_input oi JOIN ddv.input i ON i.id = oi.input_id WHERE oi.output_id = o.id), '{}') AS covers
       FROM ddv.output o WHERE o.project_id = $1 ORDER BY o.created_at`,
  );
  const reviews = await q<ProjectView["reviews"][number]>(
    `SELECT r.stage, COALESCE((SELECT array_agg(u.display_name ORDER BY u.display_name) FROM kernel.app_user u WHERE u.id = ANY (r.participants)), '{}') AS participants, r.findings, r.decision, w.display_name AS "recordedByName", r.recorded_at AS "recordedAt"
       FROM ddv.review r JOIN kernel.app_user w ON w.id = r.recorded_by WHERE r.project_id = $1 ORDER BY r.recorded_at`,
  );
  const verifications = await q<ProjectView["verifications"][number]>(
    `SELECT i.ref AS "inputRef", v.method, v.criteria, v.sample_rationale AS "sampleRationale", v.protocol_ref AS "protocolRef", v.report_ref AS "reportRef", to_char(v.performed_on, 'YYYY-MM-DD') AS "performedOn", v.passed, v.summary, w.display_name AS "recordedByName"
       FROM ddv.verification v JOIN ddv.input i ON i.id = v.input_id JOIN kernel.app_user w ON w.id = v.recorded_by WHERE v.project_id = $1 ORDER BY v.recorded_at`,
  );
  const validations = await q<ProjectView["validations"][number]>(
    `SELECT v.representative_product AS "representativeProduct", v.rationale, v.evaluation_ref AS "evaluationRef", v.report_ref AS "reportRef", to_char(v.performed_on, 'YYYY-MM-DD') AS "performedOn", v.passed, v.summary, w.display_name AS "recordedByName"
       FROM ddv.validation v JOIN kernel.app_user w ON w.id = v.recorded_by WHERE v.project_id = $1 ORDER BY v.recorded_at`,
  );
  const transfers = await q<ProjectView["transfers"][number]>(
    `SELECT t.item, t.passed, t.notes, w.display_name AS "recordedByName", t.recorded_at AS "recordedAt" FROM ddv.transfer t JOIN kernel.app_user w ON w.id = t.recorded_by WHERE t.project_id = $1 ORDER BY t.recorded_at`,
  );
  const changes = await q<ProjectView["changes"][number]>(
    `SELECT c.id AS "changeId", c.seq, c.description, c.significance, c.effect_delivered AS "effectDelivered", c.effect_risk AS "effectRisk", c.needs_verification AS "needsVerification", c.needs_validation AS "needsValidation",
            c.change_ref AS "changeRef", c.status, c.decision_reason AS "decisionReason", d.display_name AS "decidedByName"
       FROM ddv.change c LEFT JOIN kernel.app_user d ON d.id = c.decided_by WHERE c.project_id = $1 ORDER BY c.seq`,
  );
  return { ...p, inputs, outputs, reviews, verifications, validations, transfers, changes };
}

async function load(client: pg.ClientBase, projectId: string, allowed: ProjectStatus[], what: string): Promise<ProjectView> {
  const p = await getProject(client, projectId);
  if (!allowed.includes(p.status)) throw new Error(`${what} is not possible while the project is ${p.status}`);
  return p;
}

export type SignedResult<T> = ({ ok: true } & T) | { ok: false; code: RefusalCode | "signature_rejected"; message: string };
type Sig = { verifier: TransitionDeps["verifier"]; credentials: Credentials };

async function sign(client: pg.ClientBase, s: Sig, meaning: string, p: ProjectView, content: Record<string, unknown>) {
  return signRecord(client, s.verifier, { credentials: s.credentials, meaning, recordType: "ddv.project", recordId: p.projectId, recordVersion: 1, content: { number: p.number, ...content } });
}
const rejected = (reason: string) => ({ ok: false as const, code: "signature_rejected" as const, message: `e-signature rejected: ${reason}` });

const InputFields = z.object({ projectId: z.uuid(), ref: text, kind: z.enum(["functional", "regulatory", "standard", "risk", "earlier_design", "other"]), requirement: text, source: text });
export type InputFields = z.input<typeof InputFields>;

/** Records a draft design input (DDV-REQ-003). Needs ddv.manage; the project is in planning or development. Audited. */
export async function addInput(client: pg.ClientBase, input: InputFields): Promise<{ inputId: string }> {
  const userId = await requirePermission(client, "ddv.manage");
  const f = InputFields.parse(input);
  await load(client, f.projectId, ["planning", "development"], "adding an input");
  const id = (await client.query<{ id: string }>(
    `INSERT INTO ddv.input (tenant_id, project_id, ref, kind, requirement, source, created_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6) RETURNING id`,
    [f.projectId, f.ref, f.kind, f.requirement, f.source, userId],
  )).rows[0]?.id as string;
  await appendAuditEvent(client, { action: "ddv.input.added", recordType: "ddv.input", recordId: id, after: f });
  return { inputId: id };
}

async function approveItem(client: pg.ClientBase, s: Sig, kind: "input" | "output", itemId: string): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "ddv.approve");
  const table = `ddv.${kind}`;
  const row = (await client.query<{ project_id: string; ref: string; status: ItemStatus }>(`SELECT project_id, ref, status FROM ${table} WHERE id = $1`, [itemId])).rows[0];
  if (row === undefined) throw new Error(`unknown design ${kind} ${itemId}`);
  if (row.status !== "draft") throw new Error(`the design ${kind} is ${row.status}, not a draft`);
  const p = await load(client, row.project_id, ["planning", "development"], `approving an ${kind}`);
  const signed = await sign(client, s, `Design ${kind} approved`, p, { [kind]: row.ref });
  if (!signed.ok) return rejected(signed.reason);
  await client.query(`UPDATE ${table} SET status = 'approved', approved_by = $2, signature_id = $3 WHERE id = $1`, [itemId, userId, signed.signatureId]);
  await appendAuditEvent(client, { action: `ddv.${kind}.approved`, recordType: table, recordId: itemId, after: { ref: row.ref } });
  return { ok: true };
}

/** Approves a draft input with an e-signature (DDV-REQ-003). Needs ddv.approve. */
export const approveInput = (client: pg.ClientBase, deps: TransitionDeps, input: { inputId: string; credentials: Credentials }) => approveItem(client, { verifier: deps.verifier, credentials: input.credentials }, "input", input.inputId);

/** Approves a draft output with an e-signature (DDV-REQ-004). Needs ddv.approve. */
export const approveOutput = (client: pg.ClientBase, deps: TransitionDeps, input: { outputId: string; credentials: Credentials }) => approveItem(client, { verifier: deps.verifier, credentials: input.credentials }, "output", input.outputId);

/** Supersedes an approved input with a new draft and a reason (DDV-REQ-003). Needs ddv.manage. */
export async function supersedeInput(client: pg.ClientBase, input: { inputId: string; reason: string; ref: string; kind: InputKind; requirement: string; source: string }): Promise<{ inputId: string }> {
  const userId = await requirePermission(client, "ddv.manage");
  const old = (await client.query<{ project_id: string; status: ItemStatus }>(`SELECT project_id, status FROM ddv.input WHERE id = $1`, [input.inputId])).rows[0];
  if (old === undefined) throw new Error(`unknown design input ${input.inputId}`);
  if (old.status !== "approved") throw new Error("only an approved input can be superseded");
  if (input.reason.trim() === "") throw new Error("a reason is required");
  const f = InputFields.omit({ projectId: true }).parse(input);
  await load(client, old.project_id, ["planning", "development"], "superseding an input");
  const id = (await client.query<{ id: string }>(
    `INSERT INTO ddv.input (tenant_id, project_id, ref, kind, requirement, source, supersedes, supersede_reason, created_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [old.project_id, f.ref, f.kind, f.requirement, f.source, input.inputId, input.reason.trim(), userId],
  )).rows[0]?.id as string;
  await client.query(`UPDATE ddv.input SET status = 'superseded' WHERE id = $1`, [input.inputId]);
  await appendAuditEvent(client, { action: "ddv.input.superseded", recordType: "ddv.input", recordId: input.inputId, reason: input.reason.trim(), after: { replacedBy: id } });
  return { inputId: id };
}

const OutputFields = z.object({ projectId: z.uuid(), ref: text, description: text, documentRef: text, acceptanceCriteria: text, covers: z.array(z.uuid()).min(1, "an output must cover at least one input") });
export type OutputFields = z.input<typeof OutputFields>;

async function insertOutput(client: pg.ClientBase, userId: string, f: z.infer<typeof OutputFields>, extra: { supersedes?: string; reason?: string } = {}): Promise<string> {
  const ok = await client.query(`SELECT 1 FROM ddv.input WHERE project_id = $1 AND status = 'approved' AND id = ANY ($2)`, [f.projectId, f.covers]);
  if (ok.rowCount !== new Set(f.covers).size) throw new Error("an output can only cover approved inputs of its own project");
  const id = (await client.query<{ id: string }>(
    `INSERT INTO ddv.output (tenant_id, project_id, ref, description, document_ref, acceptance_criteria, supersedes, supersede_reason, created_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [f.projectId, f.ref, f.description, f.documentRef, f.acceptanceCriteria, extra.supersedes ?? null, extra.reason ?? null, userId],
  )).rows[0]?.id as string;
  for (const i of new Set(f.covers)) await client.query(`INSERT INTO ddv.output_input (tenant_id, output_id, input_id) VALUES (kernel.current_tenant_id(), $1, $2)`, [id, i]);
  return id;
}

/** Records a draft design output covering approved inputs (DDV-REQ-004). Needs ddv.manage. Audited. */
export async function addOutput(client: pg.ClientBase, input: OutputFields): Promise<{ outputId: string }> {
  const userId = await requirePermission(client, "ddv.manage");
  const f = OutputFields.parse(input);
  await load(client, f.projectId, ["planning", "development"], "adding an output");
  const id = await insertOutput(client, userId, f);
  await appendAuditEvent(client, { action: "ddv.output.added", recordType: "ddv.output", recordId: id, after: f });
  return { outputId: id };
}

/** Supersedes an approved output with a new draft and a reason (DDV-REQ-004). Needs ddv.manage. */
export async function supersedeOutput(client: pg.ClientBase, input: { outputId: string; reason: string } & Omit<OutputFields, "projectId">): Promise<{ outputId: string }> {
  const userId = await requirePermission(client, "ddv.manage");
  const old = (await client.query<{ project_id: string; status: ItemStatus }>(`SELECT project_id, status FROM ddv.output WHERE id = $1`, [input.outputId])).rows[0];
  if (old === undefined) throw new Error(`unknown design output ${input.outputId}`);
  if (old.status !== "approved") throw new Error("only an approved output can be superseded");
  if (input.reason.trim() === "") throw new Error("a reason is required");
  await load(client, old.project_id, ["planning", "development"], "superseding an output");
  const f = OutputFields.parse({ ...input, projectId: old.project_id });
  const id = await insertOutput(client, userId, f, { supersedes: input.outputId, reason: input.reason.trim() });
  await client.query(`UPDATE ddv.output SET status = 'superseded' WHERE id = $1`, [input.outputId]);
  await appendAuditEvent(client, { action: "ddv.output.superseded", recordType: "ddv.output", recordId: input.outputId, reason: input.reason.trim(), after: { replacedBy: id } });
  return { outputId: id };
}

async function activeIds(client: pg.ClientBase, ids: string[]): Promise<void> {
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = ANY ($1) AND status = 'active'`, [ids])).rowCount !== new Set(ids).size) throw new Error("participants must be active users");
}

/** Records a signed design review of a plan stage (DDV-REQ-005). Needs ddv.review; the project is in development. */
export async function recordReview(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { projectId: string; stage: string; participants: string[]; findings: string; decision: "proceed" | "actions_required"; credentials: Credentials },
): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "ddv.review");
  const f = z.object({ stage: text, participants: z.array(z.uuid()).min(1, "name the participants"), findings: text, decision: z.enum(["proceed", "actions_required"]) }).parse(input);
  const p = await load(client, input.projectId, ["development"], "a design review");
  if (!p.plan.stages.some((s) => s.name === f.stage)) throw new Error(`"${f.stage}" is not a stage of the plan`);
  await activeIds(client, f.participants);
  const signed = await sign(client, { verifier: deps.verifier, credentials: input.credentials }, `Design review — ${f.stage}`, p, f);
  if (!signed.ok) return rejected(signed.reason);
  await client.query(
    `INSERT INTO ddv.review (tenant_id, project_id, stage, participants, findings, decision, recorded_by, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7)`,
    [p.projectId, f.stage, f.participants, f.findings, f.decision, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "ddv.review.recorded", recordType: "ddv.project", recordId: p.projectId, after: { stage: f.stage, decision: f.decision } });
  return { ok: true };
}

/** Records a signed verification of an approved input (DDV-REQ-006). Needs ddv.review; the project is in development. */
export async function recordVerification(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { inputId: string; method: string; criteria: string; sampleRationale: string; protocolRef: string; reportRef: string; performedOn: string; passed: boolean; summary: string; credentials: Credentials },
): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "ddv.review");
  const f = z.object({ method: text, criteria: text, sampleRationale: text, protocolRef: text, reportRef: text, performedOn: date, passed: z.boolean(), summary: text }).parse(input);
  const i = (await client.query<{ project_id: string; ref: string; status: ItemStatus }>(`SELECT project_id, ref, status FROM ddv.input WHERE id = $1`, [input.inputId])).rows[0];
  if (i === undefined) throw new Error(`unknown design input ${input.inputId}`);
  if (i.status !== "approved") throw new Error("only an approved input can be verified");
  const p = await load(client, i.project_id, ["development"], "verification");
  const signed = await sign(client, { verifier: deps.verifier, credentials: input.credentials }, `Design verification — ${i.ref}`, p, { input: i.ref, ...f });
  if (!signed.ok) return rejected(signed.reason);
  await client.query(
    `INSERT INTO ddv.verification (tenant_id, project_id, input_id, method, criteria, sample_rationale, protocol_ref, report_ref, performed_on, passed, summary, recorded_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [p.projectId, input.inputId, f.method, f.criteria, f.sampleRationale, f.protocolRef, f.reportRef, f.performedOn, f.passed, f.summary, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "ddv.verification.recorded", recordType: "ddv.project", recordId: p.projectId, after: { input: i.ref, passed: f.passed } });
  return { ok: true };
}

/** Records a signed design validation (DDV-REQ-007). Needs ddv.review; the project is in development. */
export async function recordValidation(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { projectId: string; representativeProduct: string; rationale: string; evaluationRef?: string; reportRef: string; performedOn: string; passed: boolean; summary: string; credentials: Credentials },
): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "ddv.review");
  const f = z.object({ representativeProduct: text, rationale: text, evaluationRef: text.optional(), reportRef: text, performedOn: date, passed: z.boolean(), summary: text }).parse(input);
  const p = await load(client, input.projectId, ["development"], "validation");
  const signed = await sign(client, { verifier: deps.verifier, credentials: input.credentials }, "Design validation recorded", p, f);
  if (!signed.ok) return rejected(signed.reason);
  await client.query(
    `INSERT INTO ddv.validation (tenant_id, project_id, representative_product, rationale, evaluation_ref, report_ref, performed_on, passed, summary, recorded_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [p.projectId, f.representativeProduct, f.rationale, f.evaluationRef ?? null, f.reportRef, f.performedOn, f.passed, f.summary, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "ddv.validation.recorded", recordType: "ddv.project", recordId: p.projectId, after: { passed: f.passed } });
  return { ok: true };
}

/** Records a signed design-transfer item (DDV-REQ-008). Needs ddv.manage; the project is in development. */
export async function recordTransfer(client: pg.ClientBase, deps: TransitionDeps, input: { projectId: string; item: string; passed: boolean; notes: string; credentials: Credentials }): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "ddv.manage");
  const f = z.object({ item: text, passed: z.boolean(), notes: text }).parse(input);
  const p = await load(client, input.projectId, ["development"], "design transfer");
  const signed = await sign(client, { verifier: deps.verifier, credentials: input.credentials }, `Design transfer — ${f.item}`, p, f);
  if (!signed.ok) return rejected(signed.reason);
  await client.query(`INSERT INTO ddv.transfer (tenant_id, project_id, item, passed, notes, recorded_by, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`, [p.projectId, f.item, f.passed, f.notes, userId, signed.signatureId]);
  await appendAuditEvent(client, { action: "ddv.transfer.recorded", recordType: "ddv.project", recordId: p.projectId, after: { item: f.item, passed: f.passed } });
  return { ok: true };
}

const ChangeFields = z.object({ description: text, significance: text, effectDelivered: text, effectRisk: text, needsVerification: z.boolean(), needsValidation: z.boolean(), changeRef: text.optional() });
export type ChangeFields = z.input<typeof ChangeFields>;

/** Proposes a design change (DDV-REQ-009). Needs ddv.manage; the project is in development or completed. Audited. */
export async function proposeChange(client: pg.ClientBase, input: ChangeFields & { projectId: string }): Promise<{ changeId: string; seq: number }> {
  const userId = await requirePermission(client, "ddv.manage");
  const f = ChangeFields.parse(input);
  const p = await load(client, input.projectId, ["development", "completed"], "a design change");
  const row = (await client.query<{ id: string; seq: number }>(
    `INSERT INTO ddv.change (tenant_id, project_id, seq, description, significance, effect_delivered, effect_risk, needs_verification, needs_validation, change_ref, proposed_by)
     VALUES (kernel.current_tenant_id(), $1, (SELECT COALESCE(max(seq), 0) + 1 FROM ddv.change WHERE project_id = $1), $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, seq`,
    [p.projectId, f.description, f.significance, f.effectDelivered, f.effectRisk, f.needsVerification, f.needsValidation, f.changeRef ?? null, userId],
  )).rows[0] as { id: string; seq: number };
  await appendAuditEvent(client, { action: "ddv.change.proposed", recordType: "ddv.change", recordId: row.id, after: { number: p.number, seq: row.seq, ...f } });
  return { changeId: row.id, seq: row.seq };
}

/** Approves or rejects a proposed design change with an e-signature and reason (DDV-REQ-009). Needs ddv.approve. */
export async function decideChange(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { changeId: string; decision: "approved" | "rejected"; reason: string; credentials: Credentials },
): Promise<SignedResult<object>> {
  const userId = await requirePermission(client, "ddv.approve");
  if (input.reason.trim() === "") throw new Error("a reason is required");
  const c = (await client.query<{ project_id: string; seq: number; status: string; needs_verification: boolean; needs_validation: boolean; change_ref: string | null }>(
    `SELECT project_id, seq, status, needs_verification, needs_validation, change_ref FROM ddv.change WHERE id = $1`,
    [input.changeId],
  )).rows[0];
  if (c === undefined) throw new Error(`unknown design change ${input.changeId}`);
  if (c.status !== "proposed") throw new Error(`the change is already ${c.status}`);
  const p = await getProject(client, c.project_id);
  const signed = await sign(client, { verifier: deps.verifier, credentials: input.credentials }, `Design change ${input.decision === "approved" ? "approved" : "rejected"}`, p, { change: c.seq, decision: input.decision, reason: input.reason.trim() });
  if (!signed.ok) return rejected(signed.reason);
  await client.query(`UPDATE ddv.change SET status = $2, decision_reason = $3, decided_by = $4, signature_id = $5 WHERE id = $1`, [input.changeId, input.decision, input.reason.trim(), userId, signed.signatureId]);
  await appendAuditEvent(client, { action: `ddv.change.${input.decision}`, recordType: "ddv.change", recordId: input.changeId, reason: input.reason.trim() });
  if (input.decision === "approved") {
    await publishEvent(client, { type: "ddv.change.approved", version: 1, payload: { projectId: p.projectId, number: p.number, seq: c.seq, needsVerification: c.needs_verification, needsValidation: c.needs_validation, changeRef: c.change_ref } });
  }
  return { ok: true };
}

const reasonsOf = (r: { gateResults?: { checks: { outcome: string; reason: string | null }[] }[]; message: string }) => {
  const reasons = (r.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((x): x is string => Boolean(x));
  return reasons.length > 0 ? reasons.join("; ") : r.message;
};

async function move(client: pg.ClientBase, deps: TransitionDeps, p: ProjectView, action: string, extra: { reason?: string; credentials?: Credentials }) {
  const result = await transition(client, deps, {
    instanceId: p.workflowInstanceId,
    action,
    ...(extra.reason === undefined ? {} : { reason: extra.reason }),
    ...(extra.credentials === undefined ? {} : { signature: { credentials: extra.credentials } }),
    content: { number: p.number, name: p.name, plan: p.plan, inputs: p.inputs.filter((i) => i.status === "approved").map((i) => i.ref), outputs: p.outputs.filter((o) => o.status === "approved").map((o) => o.ref) },
    recordVersion: 1,
    gateContext: { projectId: p.projectId },
  });
  if (!result.ok) return { ok: false as const, code: result.code, message: reasonsOf(result) };
  const status = result.instance.state as ProjectStatus;
  await client.query(`UPDATE ddv.project SET status = $2 WHERE id = $1`, [p.projectId, status]);
  await publishEvent(client, { type: "ddv.project.status_changed", version: 1, payload: { projectId: p.projectId, number: p.number, from: p.status, to: status } });
  return { ok: true as const, status };
}

type Moved = { ok: true; status: ProjectStatus } | { ok: false; code: RefusalCode; message: string };

/** Approves the design plan with an e-signature; development starts (DDV-REQ-002). Needs ddv.approve. */
export async function approvePlan(client: pg.ClientBase, deps: TransitionDeps, input: { projectId: string; credentials: Credentials }): Promise<Moved> {
  return move(client, deps, await getProject(client, input.projectId), "approve_plan", { credentials: input.credentials });
}

/** Completes the project with an e-signature, through the mandatory gate (DDV-REQ-010). Needs ddv.approve. */
export async function completeProject(client: pg.ClientBase, deps: TransitionDeps, input: { projectId: string; credentials: Credentials }): Promise<Moved> {
  return move(client, deps, await getProject(client, input.projectId), "complete", { credentials: input.credentials });
}

/** Cancels the project with a reason (DDV-REQ-011). Needs ddv.manage. */
export async function cancelProject(client: pg.ClientBase, deps: TransitionDeps, input: { projectId: string; reason: string }): Promise<Moved> {
  return move(client, deps, await getProject(client, input.projectId), "cancel", { reason: input.reason });
}

export interface ProjectListItem {
  projectId: string;
  number: string;
  name: string;
  managerName: string;
  status: ProjectStatus;
  approvedInputs: number;
  verifiedInputs: number;
}

/** The register of design projects (DDV-REQ-012). */
export async function listProjects(client: pg.ClientBase): Promise<ProjectListItem[]> {
  const { rows } = await client.query<ProjectListItem>(
    `SELECT p.id AS "projectId", p.number, p.name, u.display_name AS "managerName", p.status,
            (SELECT count(*)::int FROM ddv.input i WHERE i.project_id = p.id AND i.status = 'approved') AS "approvedInputs",
            (SELECT count(*)::int FROM ddv.input i WHERE i.project_id = p.id AND i.status = 'approved'
                AND (SELECT v.passed FROM ddv.verification v WHERE v.input_id = i.id ORDER BY v.recorded_at DESC LIMIT 1) IS TRUE) AS "verifiedInputs"
       FROM ddv.project p JOIN kernel.app_user u ON u.id = p.manager_user_id ORDER BY p.number`,
  );
  return rows;
}

/** Traceability matrix of the current design (DDV-REQ-012): each approved input, its approved outputs and its latest verification. */
export async function traceability(client: pg.ClientBase, projectId: string): Promise<{ input: string; requirement: string; outputs: string[]; verification: "passed" | "failed" | "none" }[]> {
  const p = await getProject(client, projectId);
  return p.inputs.filter((i) => i.status === "approved").map((i) => ({ input: i.ref, requirement: i.requirement, outputs: i.outputRefs, verification: i.verification === null ? "none" : i.verification.passed ? "passed" : "failed" }));
}

/** History of one project: its audit events and its workflow's (DDV-REQ-012). */
export async function projectHistory(client: pg.ClientBase, projectId: string): Promise<{ at: Date; actorName: string | null; action: string; reason: string | null }[]> {
  const p = await getProject(client, projectId);
  const { rows } = await client.query<{ at: Date; actorName: string | null; action: string; reason: string | null }>(
    `SELECT e.occurred_at AS at, u.display_name AS "actorName", e.action, e.reason
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id
      WHERE e.record_id IN ($1::text, $2::text) OR e.record_id IN (SELECT id::text FROM ddv.input WHERE project_id = $1::uuid UNION SELECT id::text FROM ddv.output WHERE project_id = $1::uuid UNION SELECT id::text FROM ddv.change WHERE project_id = $1::uuid)
      ORDER BY e.seq`,
    [p.projectId, p.workflowInstanceId],
  );
  return rows;
}

/** DDV's interlock (DDV-REQ-010): the project completes only when its design file is complete. Mandatory. */
export function registerDdvGates(gates: GateRegistry): void {
  gates.register("ddv.project.complete", {
    id: "ddv.design_file_complete",
    plugin: "ddv",
    mandatory: true,
    async check(client, context) {
      const p = await getProject(client, String(context.projectId));
      const problems: string[] = [];
      const inputs = p.inputs.filter((i) => i.status === "approved");
      if (inputs.length === 0) problems.push("no approved design input");
      const uncovered = inputs.filter((i) => i.outputRefs.length === 0).map((i) => i.ref);
      if (uncovered.length > 0) problems.push(`inputs without an approved output: ${uncovered.join(", ")}`);
      const unverified = inputs.filter((i) => i.verification?.passed !== true).map((i) => i.ref);
      if (unverified.length > 0) problems.push(`inputs without a passing verification: ${unverified.join(", ")}`);
      if (p.validations.at(-1)?.passed !== true) problems.push("no passing design validation");
      const proceeded = new Set(p.reviews.filter((r) => r.decision === "proceed").map((r) => r.stage));
      const unreviewed = p.plan.stages.filter((s) => s.reviewPoint && !proceeded.has(s.name)).map((s) => s.name);
      if (unreviewed.length > 0) problems.push(`review points without a "proceed" review: ${unreviewed.join(", ")}`);
      const latest = new Map<string, boolean>();
      for (const t of p.transfers) latest.set(t.item, t.passed);
      if (latest.size === 0) problems.push("no design transfer item recorded");
      const failedTransfer = [...latest].filter(([, ok]) => !ok).map(([item]) => item);
      if (failedTransfer.length > 0) problems.push(`transfer items not passed: ${failedTransfer.join(", ")}`);
      if (p.changes.some((c) => c.status === "proposed")) problems.push("a design change is awaiting decision");
      return problems.length === 0 ? { outcome: "pass" } : { outcome: "fail", reason: problems.join("; ") };
    },
  });
}
