import { appendAuditEvent, hasPermission, publishEvent, transition, withTenant, type GateRegistry, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type { Credentials } from "@qms/kernel";
import type pg from "pg";
import { getRevision, revisionSignedContent, type RevisionView } from "./documents";
import { cancelAcknowledgements, distributeRevision } from "./distribution";
import { notifyAfterAction } from "./notify";
import { endRevision } from "./retention";
import { userMay } from "./permissions";
import { DOC_REVISION_WORKFLOW } from "./workflow";
import { closeReview, scheduleReview } from "./review-schedule";
import { missingSections } from "./sections";

const DAY_MS = 86_400_000;

export type RevisionAction = "submit" | "return" | "check" | "reject" | "approve" | "withdraw";

export interface RevisionActionInput {
  revisionId: string;
  action: RevisionAction;
  reason?: string;
  signature?: { credentials: Credentials; reason?: string };
  /** Required for "approve": today or later (YYYY-MM-DD). */
  effectiveDate?: string;
}

export type RevisionRefusal = RefusalCode | "incomplete" | "effective_date_required" | "effective_date_in_past" | "closed";
export type RevisionActionResult =
  | { ok: true; status: string }
  | { ok: false; code: RevisionRefusal; message: string; missing?: string[] };

/** Effective date + months (clamped to month end) - offset days, as YYYY-MM-DD (DOC-REQ-040). */
export function computeRevisionDueDate(effectiveDate: string, months: number, offsetDays: number): string {
  const [y, m, d] = effectiveDate.split("-").map(Number) as [number, number, number];
  const monthIndex = m - 1 + months;
  const year = y + Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const due = Date.UTC(year, month, Math.min(d, lastDay)) - offsetDays * DAY_MS;
  return new Date(due).toISOString().slice(0, 10);
}

/** Facts about a revision that other plugins (e.g. PEO) need, shared by the approved and effective events. */
function revisionFacts(rev: RevisionView) {
  return {
    documentId: rev.documentId,
    docNumber: rev.docNumber,
    revisionId: rev.revisionId,
    revisionNo: rev.revisionNo,
    documentTypeCode: rev.typeCode,
    department: rev.department,
    changeType: rev.changeType,
    trainingRequired: rev.trainingRequired,
    effectiveDate: rev.effectiveDate,
  };
}

/**
 * Makes an approved revision effective if the `doc.revision.make_effective` gate passes (DOC-REQ-027, 028):
 * the previous effective revision is superseded in the same transaction and both events are published.
 */
async function activateRevision(client: pg.ClientBase, gates: GateRegistry, rev: RevisionView): Promise<boolean> {
  const gate = await gates.evaluate(client, "doc.revision.make_effective", {
    revisionId: rev.revisionId,
    documentId: rev.documentId,
    trainingRequired: rev.trainingRequired,
  });
  if (gate.outcome === "fail") {
    await appendAuditEvent(client, {
      action: "doc.revision.activation_blocked",
      recordType: "doc.revision",
      recordId: rev.revisionId,
      after: { gateEvaluationId: gate.evaluationId },
    });
    return false;
  }
  const previous = await client.query<{ id: string }>(
    `SELECT id FROM doc.revision WHERE document_id = $1 AND status = 'effective' FOR UPDATE`,
    [rev.documentId],
  );
  const previousId = previous.rows[0]?.id ?? null;
  if (previousId !== null) {
    await client.query(`UPDATE doc.revision SET status = 'superseded' WHERE id = $1`, [previousId]);
    await closeReview(client, previousId, "cancelled");
    await cancelAcknowledgements(client, previousId);
    await endRevision(client, previousId);
    await publishEvent(client, {
      type: "doc.revision.superseded",
      version: 1,
      payload: { documentId: rev.documentId, revisionId: previousId, supersededByRevisionId: rev.revisionId },
    });
  }
  await client.query(`UPDATE doc.revision SET status = 'effective' WHERE id = $1`, [rev.revisionId]);
  await scheduleReview(client, rev, rev.revisionDueDate as string);
  await distributeRevision(client, rev);
  await publishEvent(client, {
    type: "doc.revision.effective",
    version: 1,
    payload: { ...revisionFacts(rev), previousRevisionId: previousId },
  });
  await appendAuditEvent(client, {
    action: "doc.revision.effective",
    recordType: "doc.revision",
    recordId: rev.revisionId,
    recordVersion: rev.revisionNo,
    after: { status: "effective", supersededRevisionId: previousId },
  });
  return true;
}

/**
 * Performs a workflow action on a revision (DOC-REQ-020..029). DOC adds its own checks (complete sections
 * before submit, effective date for approve, no actions on superseded/obsolete/withdrawn revisions), runs
 * the kernel workflow transition with the signature bound to the revision content, and keeps the revision
 * status in line. An approval effective today activates the revision at once.
 */
export async function actOnRevision(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: RevisionActionInput,
): Promise<RevisionActionResult> {
  const rev = await getRevision(client, input.revisionId, true);
  if (["superseded", "obsolete", "withdrawn"].includes(rev.status)) {
    return { ok: false, code: "closed", message: `revision is ${rev.status}` };
  }
  // DOC-REQ-092: the kernel checks the permission tenant-wide; DOC narrows it to the document's type and department.
  const transitionPermission = DOC_REVISION_WORKFLOW.transitions.find((t) => t.action === input.action)?.permission;
  if (transitionPermission !== undefined) {
    const me = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
    const userId = (me.rows as [{ id: string | null }])[0].id;
    if (userId !== null && (await hasPermission(client, userId, transitionPermission)) && !(await userMay(client, userId, transitionPermission, { typeCode: rev.typeCode, department: rev.department }))) {
      return { ok: false, code: "permission_denied", message: `${transitionPermission} does not cover ${[rev.typeCode, rev.department].filter(Boolean).join(" / ")}` };
    }
  }
  if (input.action === "submit") {
    const missing = rev.authoringMode === "structured" ? missingSections(rev) : rev.sourceFileId === null ? ["file"] : [];
    if (missing.length > 0) return { ok: false, code: "incomplete", message: "required sections are missing", missing };
  }
  if (input.action === "approve") {
    if (input.effectiveDate === undefined) return { ok: false, code: "effective_date_required", message: "an effective date is required" };
    const { rows } = await client.query<{ past: boolean }>(`SELECT $1::date < current_date AS past`, [input.effectiveDate]);
    if ((rows as [{ past: boolean }])[0].past) {
      return { ok: false, code: "effective_date_in_past", message: "the effective date cannot be in the past" };
    }
  }

  const result = await transition(client, deps, {
    instanceId: rev.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content: await revisionSignedContent(client, rev.revisionId),
    recordVersion: rev.revisionNo,
    gateContext: { revisionId: rev.revisionId, documentId: rev.documentId },
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  const actor = await client.query<{ id: string }>(`SELECT current_setting('app.user_id') AS id`);
  await notifyAfterAction(client, rev, input.action, (actor.rows as [{ id: string }])[0].id, input.effectiveDate);

  const state = result.instance.state;
  if (state === "withdrawn") {
    const wasEffective = rev.status === "effective";
    const status = wasEffective ? "obsolete" : "withdrawn";
    await client.query(`UPDATE doc.revision SET status = $2 WHERE id = $1`, [rev.revisionId, status]);
    await endRevision(client, rev.revisionId);
    if (wasEffective) {
      await client.query(`UPDATE doc.document SET status = 'withdrawn' WHERE id = $1`, [rev.documentId]);
      await closeReview(client, rev.revisionId, "cancelled");
      await cancelAcknowledgements(client, rev.revisionId);
      await publishEvent(client, {
        type: "doc.revision.obsoleted",
        version: 1,
        payload: { documentId: rev.documentId, revisionId: rev.revisionId, reason: input.reason },
      });
    }
    return { ok: true, status };
  }

  if (state !== "approved") {
    await client.query(`UPDATE doc.revision SET status = $2 WHERE id = $1`, [rev.revisionId, state]);
    return { ok: true, status: state };
  }

  // Status and dates change together: an approved revision always has an effective date (DB check).
  const effectiveDate = input.effectiveDate as string;
  const dueDate = computeRevisionDueDate(effectiveDate, rev.reviewIntervalMonths, rev.reviewOffsetDays);
  await client.query(`UPDATE doc.revision SET status = 'approved', effective_date = $2, revision_due_date = $3 WHERE id = $1`, [
    rev.revisionId,
    effectiveDate,
    dueDate,
  ]);
  // DOC-REQ-099: published at approval so training can be assigned before the effective date (QM p47).
  await publishEvent(client, { type: "doc.revision.approved", version: 1, payload: revisionFacts({ ...rev, effectiveDate }) });
  const { rows } = await client.query<{ today: boolean }>(`SELECT $1::date <= current_date AS today`, [effectiveDate]);
  if (!(rows as [{ today: boolean }])[0].today) return { ok: true, status: "approved" };
  const activated = await activateRevision(client, deps.gates, { ...rev, effectiveDate, revisionDueDate: dueDate });
  return { ok: true, status: activated ? "effective" : "approved" };
}

/**
 * Daily job: activates approved revisions whose effective date has come (DOC-REQ-026, 027). Each revision is
 * handled in its own transaction; blocked ones stay approved and are retried on the next run.
 */
export async function activateDueRevisions(
  pool: pg.Pool,
  tenantId: string,
  deps: { gates: GateRegistry },
  options: { today?: string } = {},
): Promise<{ activated: number; blocked: number }> {
  const due = await withTenant(pool, { tenantId }, (c) =>
    c.query<{ id: string }>(
      `SELECT id FROM doc.revision WHERE status = 'approved' AND effective_date <= coalesce($1::date, current_date)
       ORDER BY effective_date, id`,
      [options.today ?? null],
    ),
  );
  const summary = { activated: 0, blocked: 0 };
  for (const { id } of due.rows) {
    const activated = await withTenant(pool, { tenantId }, async (c) => activateRevision(c, deps.gates, await getRevision(c, id, true)));
    summary[activated ? "activated" : "blocked"] += 1;
  }
  return summary;
}
