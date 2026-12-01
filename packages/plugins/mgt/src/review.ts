import { appendAuditEvent, completeDueItem, createNotifications, hasPermission, nextNumber, publishEvent, publishWorkflowDefinition, scheduleDueItem, startWorkflow, transition, type GateRegistry, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { objectivesDashboard } from "./objectives";
import { signedInUser } from "./people";
import { requirePermission } from "./permissions";
import { MGT_REVIEW_WORKFLOW } from "./workflow";

/** ISO 13485 5.6.2 required review inputs a–l. */
export const REVIEW_INPUTS = {
  a: "Feedback",
  b: "Complaint handling",
  c: "Reporting to regulatory authorities",
  d: "Audits",
  e: "Monitoring and measurement of processes",
  f: "Monitoring and measurement of product",
  g: "Corrective action",
  h: "Preventive action",
  i: "Follow-up actions from previous management reviews",
  j: "Changes that could affect the QMS",
  k: "Recommendations for improvement",
  l: "Applicable new or revised regulatory requirements",
} as const;
export type InputClause = keyof typeof REVIEW_INPUTS;

/** ISO 13485 5.6.3 review outputs a–d. */
export const REVIEW_OUTPUTS = {
  a: "Improvement needed to maintain the suitability, adequacy and effectiveness of the QMS and its processes",
  b: "Improvement of product related to customer requirements",
  c: "Changes needed to respond to applicable new or revised regulatory requirements",
  d: "Resource needs",
} as const;
export type OutputClause = keyof typeof REVIEW_OUTPUTS;

/**
 * A source of review-input data (MGT-REQ-032). The app registers one per plugin (audits, complaints, CAPA, …) using
 * that plugin's own exports, so MGT never imports another plugin.
 */
export interface ReviewInputProvider {
  clause: InputClause;
  source: string;
  collect(client: pg.ClientBase, period: { from: string; to: string }): Promise<string[]>;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

/** Enables management reviews: numbering, optional interval (Q-025) and the workflow (MGT-REQ-030). Needs mgt.admin. */
export async function configureReviews(client: pg.ClientBase, input: { reviewScheme: string; intervalMonths: number | null }): Promise<void> {
  await requirePermission(client, "mgt.admin");
  if ((await client.query(`SELECT 1 FROM mgt.settings`)).rowCount === 0) throw new Error("MGT is not installed for this tenant");
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.reviewScheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.reviewScheme}"`);
  const interval = z.number().int().min(1).nullable().parse(input.intervalMonths);
  await publishWorkflowDefinition(client, MGT_REVIEW_WORKFLOW);
  await client.query(`UPDATE mgt.settings SET review_scheme = $1, review_interval_months = $2`, [input.reviewScheme, interval]);
  await appendAuditEvent(client, { action: "mgt.reviews_configured", recordType: "mgt.settings", recordId: "mgt", after: input });
}

const Plan = z.object({
  title: z.string().trim().min(1),
  plannedDate: date,
  periodFrom: date,
  periodTo: date,
  chairUserId: z.uuid(),
  attendeeIds: z.array(z.uuid()).default([]),
});

/** Plans a numbered review with an empty pack (sections a–l) (MGT-REQ-031). Needs mgt.review.prepare. Tells the chair. */
export async function planReview(client: pg.ClientBase, input: z.input<typeof Plan>): Promise<{ reviewId: string; number: string }> {
  await requirePermission(client, "mgt.review.prepare");
  const p = Plan.parse(input);
  if (p.periodTo < p.periodFrom) throw new Error("the review period ends before it starts");
  const scheme = (await client.query<{ s: string | null }>(`SELECT review_scheme AS s FROM mgt.settings`)).rows[0]?.s ?? null;
  if (!scheme) throw new Error("management reviews are not configured for this tenant");
  if (!(await hasPermission(client, p.chairUserId, "mgt.review.approve"))) throw new Error("the chair must hold mgt.review.approve (top management)");
  const known = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = ANY($1) AND status = 'active'`, [p.attendeeIds]);
  if (known.rowCount !== new Set(p.attendeeIds).size) throw new Error("every attendee must be an active user");
  const number = await nextNumber(client, scheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "mgt.review", recordType: "mgt.review", recordId: id });
  await client.query(
    `INSERT INTO mgt.review (tenant_id, id, number, title, planned_date, period_from, period_to, chair_user_id, attendee_ids, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, number, p.title, p.plannedDate, p.periodFrom, p.periodTo, p.chairUserId, [...new Set(p.attendeeIds)], wf.id],
  );
  for (const clause of Object.keys(REVIEW_INPUTS)) {
    await client.query(`INSERT INTO mgt.review_input (tenant_id, review_id, clause) VALUES (kernel.current_tenant_id(), $1, $2)`, [id, clause]);
  }
  await appendAuditEvent(client, { action: "mgt.review.planned", recordType: "mgt.review", recordId: id, after: { number, ...p } });
  await createNotifications(client, { userIds: [p.chairUserId], kind: "mgt.review_planned", title: `Management review planned: ${number} on ${p.plannedDate}`, link: `/reviews/${id}`, dedupeKey: `mgt:review:${id}:planned` });
  return { reviewId: id, number };
}

export type ReviewStatus = "planned" | "held" | "closed" | "cancelled";

export interface ReviewView {
  reviewId: string;
  number: string;
  title: string;
  plannedDate: string;
  periodFrom: string;
  periodTo: string;
  chairUserId: string;
  chairName: string;
  attendees: string[];
  status: ReviewStatus;
  workflowInstanceId: string;
  minutes: string | null;
  inputs: { clause: InputClause; title: string; lines: { source: string; text: string }[]; notes: string | null; compiledAt: Date | null }[];
  outputs: { outputId: string; clause: OutputClause; title: string; decision: string; actions: { actionId: string; description: string; ownerUserId: string; ownerName: string; dueDate: string; status: "open" | "done"; evidence: string | null }[] }[];
}

/** One review with its pack, outputs and actions. Throws for an unknown id (also another tenant's). */
export async function getReview(client: pg.ClientBase, reviewId: string): Promise<ReviewView> {
  const { rows } = await client.query<Omit<ReviewView, "inputs" | "outputs">>(
    `SELECT r.id AS "reviewId", r.number, r.title, to_char(r.planned_date, 'YYYY-MM-DD') AS "plannedDate", to_char(r.period_from, 'YYYY-MM-DD') AS "periodFrom",
            to_char(r.period_to, 'YYYY-MM-DD') AS "periodTo", r.chair_user_id AS "chairUserId", u.display_name AS "chairName",
            array(SELECT a.display_name FROM kernel.app_user a WHERE a.id = ANY(r.attendee_ids) ORDER BY a.display_name) AS attendees,
            r.status, r.workflow_instance_id AS "workflowInstanceId", r.minutes
       FROM mgt.review r JOIN kernel.app_user u ON u.id = r.chair_user_id WHERE r.id = $1`,
    [reviewId],
  );
  const r = rows[0];
  if (r === undefined) throw new Error(`unknown review ${reviewId}`);
  const inputs = await client.query<{ clause: InputClause; lines: { source: string; text: string }[]; notes: string | null; compiledAt: Date | null }>(
    `SELECT clause, lines, notes, compiled_at AS "compiledAt" FROM mgt.review_input WHERE review_id = $1 ORDER BY clause`,
    [reviewId],
  );
  const outputs = await client.query<{ outputId: string; clause: OutputClause; decision: string }>(
    `SELECT id AS "outputId", clause, decision FROM mgt.review_output WHERE review_id = $1 ORDER BY clause, created_at`,
    [reviewId],
  );
  const actions = await client.query<ReviewView["outputs"][number]["actions"][number] & { outputId: string }>(
    `SELECT a.id AS "actionId", a.output_id AS "outputId", a.description, a.owner_user_id AS "ownerUserId", u.display_name AS "ownerName",
            to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate", a.status, a.evidence
       FROM mgt.review_action a JOIN kernel.app_user u ON u.id = a.owner_user_id WHERE a.review_id = $1 ORDER BY a.created_at`,
    [reviewId],
  );
  return {
    ...r,
    inputs: inputs.rows.map((i) => ({ ...i, title: REVIEW_INPUTS[i.clause] })),
    outputs: outputs.rows.map((o) => ({ ...o, title: REVIEW_OUTPUTS[o.clause], actions: actions.rows.filter((a) => a.outputId === o.outputId).map(({ outputId: _o, ...a }) => a) })),
  };
}

async function planned(client: pg.ClientBase, reviewId: string): Promise<ReviewView> {
  await requirePermission(client, "mgt.review.prepare");
  const r = await getReview(client, reviewId);
  if (r.status !== "planned") throw new Error(`the review is ${r.status}; its pack can no longer change`);
  return r;
}

/** MGT's own inputs: objectives (e), previous review actions (i), changes (j). */
const BUILT_IN: ReviewInputProvider[] = [
  {
    clause: "e",
    source: "Quality objectives",
    async collect(client) {
      const unit = (u: string) => (u === "" ? "" : ` ${u}`);
      return (await objectivesDashboard(client)).map((o) => `${o.ref} ${o.statement}: ${o.latest ? `${o.latest.actual}${unit(o.unit)} (${o.latest.rating}) vs target ${o.target}${unit(o.unit)}` : "no value yet"}`);
    },
  },
  {
    clause: "i",
    source: "Previous management reviews",
    async collect(client, period) {
      const { rows } = await client.query<{ line: string }>(
        `SELECT r.number || ': ' || a.description || ' — ' || CASE WHEN a.status = 'done' THEN 'done (' || a.evidence || ')' ELSE 'open, due ' || to_char(a.due_date, 'YYYY-MM-DD') END AS line
           FROM mgt.review_action a JOIN mgt.review r ON r.id = a.review_id WHERE r.status IN ('held', 'closed') AND r.period_to < $1::date ORDER BY r.number, a.created_at`,
        [period.from],
      );
      return rows.map((x) => x.line);
    },
  },
  {
    clause: "j",
    source: "Change control",
    async collect(client, period) {
      const { rows } = await client.query<{ line: string }>(
        `SELECT c.number || ' ' || c.title || ' (' || c.status || ')' AS line FROM mgt.change c
          WHERE c.created_at::date BETWEEN $1::date AND $2::date OR (c.status NOT IN ('closed', 'rejected', 'cancelled')) ORDER BY c.number`,
        [period.from, period.to],
      );
      return rows.map((x) => x.line);
    },
  },
];

/**
 * Compiles the review pack (MGT-REQ-032): every provider (MGT's own plus those the app passes) contributes lines to its
 * clause for the review period. Re-running replaces earlier lines; notes are kept. Planned reviews only. Audited.
 */
export async function compileReviewInputs(client: pg.ClientBase, input: { reviewId: string; providers: ReviewInputProvider[] }): Promise<Record<InputClause, number>> {
  const r = await planned(client, input.reviewId);
  const period = { from: r.periodFrom, to: r.periodTo };
  const lines: Record<string, { source: string; text: string }[]> = Object.fromEntries(Object.keys(REVIEW_INPUTS).map((k) => [k, []]));
  for (const p of [...BUILT_IN, ...input.providers]) {
    for (const text of await p.collect(client, period)) (lines[p.clause] as { source: string; text: string }[]).push({ source: p.source, text });
  }
  for (const [clause, l] of Object.entries(lines)) {
    await client.query(`UPDATE mgt.review_input SET lines = $3, compiled_at = now() WHERE review_id = $1 AND clause = $2`, [r.reviewId, clause, JSON.stringify(l)]);
  }
  const counts = Object.fromEntries(Object.entries(lines).map(([k, l]) => [k, l.length])) as Record<InputClause, number>;
  await appendAuditEvent(client, { action: "mgt.review.compiled", recordType: "mgt.review", recordId: r.reviewId, after: counts });
  return counts;
}

/** Notes of the Management Representative on one input section (MGT-REQ-032). Planned reviews only. Audited. */
export async function setInputNotes(client: pg.ClientBase, input: { reviewId: string; clause: InputClause; notes: string }): Promise<void> {
  const r = await planned(client, input.reviewId);
  const clause = z.enum(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"]).parse(input.clause);
  await client.query(`UPDATE mgt.review_input SET notes = $3 WHERE review_id = $1 AND clause = $2`, [r.reviewId, clause, input.notes.trim() || null]);
  await appendAuditEvent(client, { action: "mgt.review.notes", recordType: "mgt.review", recordId: r.reviewId, after: { clause, notes: input.notes.trim() } });
}

/** Records a decision tagged 5.6.3 a–d (MGT-REQ-033). Planned reviews only. Audited. */
export async function addReviewOutput(client: pg.ClientBase, input: { reviewId: string; clause: OutputClause; decision: string }): Promise<string> {
  const r = await planned(client, input.reviewId);
  const clause = z.enum(["a", "b", "c", "d"]).parse(input.clause);
  if (input.decision.trim() === "") throw new Error("write the decision");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.review_output (tenant_id, review_id, clause, decision) VALUES (kernel.current_tenant_id(), $1, $2, $3) RETURNING id`,
    [r.reviewId, clause, input.decision.trim()],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "mgt.review.output", recordType: "mgt.review", recordId: r.reviewId, after: { outputId: id, clause, decision: input.decision.trim() } });
  return id;
}

/** Adds an action to an output, with owner, due date and reminder (MGT-REQ-033). Planned or held reviews. Audited. */
export async function addReviewAction(client: pg.ClientBase, input: { reviewId: string; outputId: string; description: string; ownerUserId: string; dueDate: string }): Promise<string> {
  await requirePermission(client, "mgt.review.prepare");
  const r = await getReview(client, input.reviewId);
  if (r.status !== "planned" && r.status !== "held") throw new Error(`the review is ${r.status}`);
  if (!r.outputs.some((o) => o.outputId === input.outputId)) throw new Error("unknown output of this review");
  if (input.description.trim() === "") throw new Error("describe the action");
  date.parse(input.dueDate);
  if ((await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [input.ownerUserId])).rowCount === 0) throw new Error("the owner must be an active user");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.review_action (tenant_id, review_id, output_id, description, owner_user_id, due_date) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5) RETURNING id`,
    [r.reviewId, input.outputId, input.description.trim(), input.ownerUserId, input.dueDate],
  );
  const id = (rows as [{ id: string }])[0].id;
  await scheduleDueItem(client, {
    kind: "mgt.review_action",
    recordType: "mgt.review_action",
    recordId: id,
    title: `Management review action due: ${r.number}`,
    link: `/reviews/${r.reviewId}`,
    dueAt: new Date(`${input.dueDate}T00:00:00Z`),
    reminderDays: [0],
    assigneeUserId: input.ownerUserId,
  });
  await appendAuditEvent(client, { action: "mgt.review.action_added", recordType: "mgt.review", recordId: r.reviewId, after: { actionId: id, description: input.description.trim(), ownerUserId: input.ownerUserId, dueDate: input.dueDate } });
  return id;
}

/** Completes a review action with evidence: its owner or the Management Representative (MGT-REQ-033). Audited. */
export async function completeReviewAction(client: pg.ClientBase, input: { actionId: string; evidence: string }): Promise<void> {
  const me = await signedInUser(client);
  const a = (await client.query<{ review_id: string; owner_user_id: string; status: string }>(`SELECT review_id, owner_user_id, status FROM mgt.review_action WHERE id = $1`, [input.actionId])).rows[0];
  if (a === undefined) throw new Error(`unknown action ${input.actionId}`);
  if (a.owner_user_id !== me && !(await hasPermission(client, me, "mgt.review.prepare"))) throw new Error("permission denied: only the owner or the Management Representative completes this action");
  if (a.status !== "open") throw new Error("this action is already done");
  if (input.evidence.trim() === "") throw new Error("describe the evidence");
  await client.query(`UPDATE mgt.review_action SET status = 'done', evidence = $2, completed_at = now() WHERE id = $1`, [input.actionId, input.evidence.trim()]);
  await completeDueItem(client, { kind: "mgt.review_action", recordType: "mgt.review_action", recordId: input.actionId });
  await appendAuditEvent(client, { action: "mgt.review.action_done", recordType: "mgt.review", recordId: a.review_id, after: { actionId: input.actionId, evidence: input.evidence.trim() } });
}

export type ReviewAction = "hold" | "close" | "cancel";
export type ReviewActionResult = { ok: true; status: ReviewStatus } | { ok: false; code: RefusalCode | "invalid"; message: string };

/**
 * Moves a review through its workflow (MGT-REQ-034): hold (the chair signs the minutes; gated), close (gated on done
 * actions), cancel (planned, reason). Holding schedules the next review when an interval is configured.
 */
export async function actOnReview(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { reviewId: string; action: ReviewAction; signature?: { credentials: { password: string } }; minutes?: string; reason?: string },
): Promise<ReviewActionResult> {
  const r = await getReview(client, input.reviewId);
  const minutes = (input.minutes ?? "").trim();
  if (input.action === "hold") {
    const me = ((await client.query<{ id: string }>(`SELECT current_setting('app.user_id', true) AS id`)).rows as [{ id: string }])[0].id;
    if (me !== r.chairUserId) return { ok: false, code: "permission_denied", message: "only the chair approves the minutes" };
    if (minutes === "") return { ok: false, code: "invalid", message: "write the minutes" };
  }
  const result = await transition(client, deps, {
    instanceId: r.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content: { number: r.number, period: [r.periodFrom, r.periodTo], inputs: r.inputs.map((i) => ({ clause: i.clause, lines: i.lines.length, notes: i.notes })), outputs: r.outputs.map((o) => ({ clause: o.clause, decision: o.decision })), minutes },
    recordVersion: 1,
    gateContext: { reviewId: r.reviewId },
  });
  if (!result.ok) {
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((x): x is string => Boolean(x));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as ReviewStatus;
  await client.query(
    `UPDATE mgt.review SET status = $2, minutes = CASE WHEN $2 = 'held' THEN $3 ELSE minutes END, held_at = CASE WHEN $2 = 'held' THEN now() ELSE held_at END,
            closed_at = CASE WHEN $2 = 'closed' THEN now() END WHERE id = $1`,
    [r.reviewId, status, minutes],
  );
  if (status === "held") {
    await publishEvent(client, { type: "mgt.review.held", version: 1, payload: { reviewId: r.reviewId, number: r.number } });
    const interval = (await client.query<{ m: number | null }>(`SELECT review_interval_months AS m FROM mgt.settings`)).rows[0]?.m ?? null;
    if (interval !== null) {
      await completeDueItem(client, { kind: "mgt.review_due", recordType: "mgt.settings", recordId: "review" });
      const due = (await client.query<{ d: Date }>(`SELECT (current_date + make_interval(months => $1))::timestamptz AS d`, [interval])).rows[0]?.d as Date;
      await scheduleDueItem(client, { kind: "mgt.review_due", recordType: "mgt.settings", recordId: "review", title: "Next management review due", link: "/reviews", dueAt: due, reminderDays: [30, 0], assigneePermission: "mgt.review.prepare" });
    }
  }
  return { ok: true, status };
}

export interface ReviewListItem {
  reviewId: string;
  number: string;
  title: string;
  plannedDate: string;
  status: ReviewStatus;
  openActions: number;
}

/** The review register, newest planned date first (MGT-REQ-035). */
export async function listReviews(client: pg.ClientBase): Promise<ReviewListItem[]> {
  const { rows } = await client.query<ReviewListItem>(
    `SELECT r.id AS "reviewId", r.number, r.title, to_char(r.planned_date, 'YYYY-MM-DD') AS "plannedDate", r.status,
            (SELECT count(*)::int FROM mgt.review_action a WHERE a.review_id = r.id AND a.status = 'open') AS "openActions"
       FROM mgt.review r ORDER BY r.planned_date DESC, r.number DESC`,
  );
  return rows;
}

/** The user's open review actions (MGT-REQ-035). */
export async function listMyReviewActions(client: pg.ClientBase, userId: string): Promise<{ reviewId: string; number: string; actionId: string; description: string; dueDate: string }[]> {
  const { rows } = await client.query<{ reviewId: string; number: string; actionId: string; description: string; dueDate: string }>(
    `SELECT r.id AS "reviewId", r.number, a.id AS "actionId", a.description, to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate"
       FROM mgt.review_action a JOIN mgt.review r ON r.id = a.review_id WHERE a.owner_user_id = $1 AND a.status = 'open' AND r.status = 'held' ORDER BY a.due_date`,
    [userId],
  );
  return rows;
}

/** Review interlocks (MGT-REQ-034): a complete pack and an output before the minutes; done actions before closure. */
export function registerReviewGates(gates: GateRegistry): void {
  gates.register("mgt.review.minutes", {
    id: "mgt.review_pack_complete",
    plugin: "mgt",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ empty: string[]; outputs: number }>(
        `SELECT array(SELECT clause FROM mgt.review_input i WHERE i.review_id = $1 AND jsonb_array_length(i.lines) = 0 AND i.notes IS NULL ORDER BY clause) AS empty,
                (SELECT count(*)::int FROM mgt.review_output o WHERE o.review_id = $1) AS outputs`,
        [String(context.reviewId)],
      );
      const r = (rows as [{ empty: string[]; outputs: number }])[0];
      if (r.empty.length > 0) return { outcome: "fail", reason: `inputs without data or a note: ${r.empty.join(", ")}` };
      if (r.outputs === 0) return { outcome: "fail", reason: "record at least one decision (output)" };
      return { outcome: "pass" };
    },
  });
  gates.register("mgt.review.closure", {
    id: "mgt.review_actions_done",
    plugin: "mgt",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM mgt.review_action WHERE review_id = $1 AND status = 'open'`, [String(context.reviewId)]);
      const open = (rows as [{ n: number }])[0].n;
      return open === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `${open} action(s) still open` };
    },
  });
}
