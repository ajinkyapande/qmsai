import type pg from "pg";
import { z } from "zod";
import { appendAuditEvent } from "../audit/append";

const NAME = /^[a-z][a-z0-9_]*$/;

const Transition = z.object({
  action: z.string().regex(NAME, "invalid action name: use lower_snake_case"),
  from: z.array(z.string()).min(1, "a transition needs at least one from-state"),
  to: z.string(),
  permission: z.string().min(1),
  reasonRequired: z.boolean().optional(),
  sod: z.object({ notSameUserAs: z.array(z.string()).min(1) }).optional(),
  gates: z.array(z.string().min(1)).optional(),
  signature: z.object({ meaning: z.string().trim().min(1, "signature meaning is required") }).optional(),
  event: z
    .object({
      type: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/, "invalid event type"),
      version: z.number().int().min(1),
    })
    .optional(),
});

const StateDue = z
  .object({
    inDays: z.number().int().min(1),
    assigneePermission: z.string().min(1),
    reminderDays: z.array(z.number().int().min(0)).optional(),
    escalateAfterDays: z.number().int().min(1).optional(),
    escalateToPermission: z.string().min(1).optional(),
  })
  .refine((d) => (d.escalateAfterDays === undefined) === (d.escalateToPermission === undefined), {
    message: "escalateAfterDays and escalateToPermission must be given together",
  });

const Definition = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, "invalid workflow key: use <plugin>.<name>"),
  initial: z.string(),
  states: z
    .array(z.object({ key: z.string().regex(NAME, "invalid state name"), final: z.boolean().optional(), due: StateDue.optional() }))
    .min(1),
  transitions: z.array(Transition),
});

export type WorkflowDefinitionInput = z.input<typeof Definition>;
export type WorkflowDefinition = z.output<typeof Definition>;
export type WorkflowTransition = WorkflowDefinition["transitions"][number];
export type WorkflowState = WorkflowDefinition["states"][number];

/** Validates a workflow definition (KER-REQ-150); throws an Error naming the first problem. */
export function parseWorkflowDefinition(input: WorkflowDefinitionInput): WorkflowDefinition {
  const def = Definition.parse(input);
  const states = new Set<string>();
  for (const s of def.states) {
    if (states.has(s.key)) throw new Error(`duplicate state "${s.key}"`);
    states.add(s.key);
  }
  const finals = new Set(def.states.filter((s) => s.final === true).map((s) => s.key));
  if (!states.has(def.initial)) throw new Error(`initial state "${def.initial}" is not a state`);
  if (finals.has(def.initial)) throw new Error("initial state cannot be final");

  const actions = new Set<string>();
  for (const t of def.transitions) {
    if (actions.has(t.action)) throw new Error(`duplicate action "${t.action}"`);
    actions.add(t.action);
    for (const s of [...t.from, t.to]) {
      if (!states.has(s)) throw new Error(`transition "${t.action}" uses unknown state "${s}"`);
    }
    for (const s of t.from) {
      if (finals.has(s)) throw new Error(`final state "${s}" cannot have outgoing transitions`);
    }
  }
  for (const t of def.transitions) {
    for (const a of t.sod?.notSameUserAs ?? []) {
      if (!actions.has(a)) throw new Error(`transition "${t.action}" refers to unknown action "${a}"`);
    }
  }
  return def;
}

/** Validates and publishes the next version of a workflow definition in the current tenant; audited. */
export async function publishWorkflowDefinition(client: pg.ClientBase, input: WorkflowDefinitionInput): Promise<number> {
  const def = parseWorkflowDefinition(input);
  const { rows } = await client.query<{ version: number }>(
    `INSERT INTO kernel.workflow_definition (tenant_id, key, version, definition, published_by)
     SELECT kernel.current_tenant_id(), $1, coalesce(max(version), 0) + 1, $2,
            NULLIF(current_setting('app.user_id', true), '')::uuid
     FROM kernel.workflow_definition WHERE key = $1
     RETURNING version`,
    [def.key, JSON.stringify(def)],
  );
  const version = (rows as [{ version: number }])[0].version;
  await appendAuditEvent(client, {
    action: "kernel.workflow.published",
    recordType: "kernel.workflow_definition",
    recordId: def.key,
    recordVersion: version,
    after: def,
  });
  return version;
}
