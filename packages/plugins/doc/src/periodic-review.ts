import { appendAuditEvent, publishEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { computeRevisionDueDate } from "./actions";
import { getRevision, openRevision, revisionSignedContent } from "./documents";
import { requireDocPermission, requirePermission } from "./permissions";
import { closeReview, reviewSettings, scheduleReview } from "./review-schedule";

const Settings = z
  .object({
    noChangeMode: z.enum(["new_revision", "renew_due_date"]),
    reminderDays: z.array(z.number().int().min(0)),
    escalateAfterDays: z.number().int().min(1).optional(),
    escalateToPermission: z.string().min(1).optional(),
  })
  .refine((s) => (s.escalateAfterDays === undefined) === (s.escalateToPermission === undefined), {
    message: "escalateAfterDays and escalateToPermission must be given together",
  });

/** Sets how periodic reviews work for the tenant (DOC-REQ-042, 043; Q-036). Needs doc.admin. */
export async function configurePeriodicReview(client: pg.ClientBase, input: z.input<typeof Settings>): Promise<void> {
  await requirePermission(client, "doc.admin");
  const s = Settings.parse(input);
  const result = await client.query(
    `UPDATE doc.settings SET periodic_no_change_mode = $1, review_reminder_days = $2, review_escalate_after_days = $3,
            review_escalate_permission = $4`,
    [s.noChangeMode, s.reminderDays, s.escalateAfterDays ?? null, s.escalateToPermission ?? null],
  );
  if (result.rowCount === 0) throw new Error("DOC is not installed for this tenant");
  await appendAuditEvent(client, { action: "doc.settings.periodic_review", recordType: "doc.settings", recordId: "periodic_review", after: s });
}

export type PeriodicReviewResult =
  | { ok: true; outcome: "no_change" | "revision_needed"; newRevisionId?: string; nextDueDate?: string }
  | { ok: false; code: "not_effective" | "comment_required" | "signature_rejected"; message: string };

/**
 * Completes the periodic review of an effective revision (DOC-REQ-041, 042) with an e-signature bound to its content.
 * "revision_needed" opens a substantive draft (comment = reason). "no_change" either opens a
 * "No change, periodic revision" draft (mode new_revision) or renews the due date (mode renew_due_date).
 */
export async function completePeriodicReview(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { revisionId: string; outcome: "no_change" | "revision_needed"; comment?: string; credentials: Credentials },
): Promise<PeriodicReviewResult> {
  await requirePermission(client, "doc.revision.review");
  const settings = await reviewSettings(client);
  if (settings === null) throw new Error("periodic review is not configured for this tenant (Q-036)");
  const rev = await getRevision(client, input.revisionId, true);
  const userId = await requireDocPermission(client, "doc.revision.review", { typeCode: rev.typeCode, department: rev.department });
  if (rev.status !== "effective") return { ok: false, code: "not_effective", message: `revision is ${rev.status}, not effective` };
  const comment = input.comment?.trim() ?? "";
  if (input.outcome === "revision_needed" && comment === "") {
    return { ok: false, code: "comment_required", message: "say what needs to change" };
  }
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: input.outcome === "no_change" ? "Reviewed — no change required" : "Reviewed — revision required",
    ...(comment === "" ? {} : { reason: comment }),
    recordType: "doc.revision",
    recordId: rev.revisionId,
    recordVersion: rev.revisionNo,
    content: await revisionSignedContent(client, rev.revisionId),
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await closeReview(client, rev.revisionId, "done");

  let newRevisionId: string | undefined;
  let nextDueDate: string | undefined;
  if (input.outcome === "no_change" && settings.noChangeMode === "renew_due_date") {
    const today = await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`);
    nextDueDate = computeRevisionDueDate((today.rows as [{ d: string }])[0].d, rev.reviewIntervalMonths, rev.reviewOffsetDays);
    await client.query(`UPDATE doc.revision SET revision_due_date = $2 WHERE id = $1`, [rev.revisionId, nextDueDate]);
    await scheduleReview(client, rev, nextDueDate);
  } else {
    const opened = await openRevision(client, userId, {
      documentId: rev.documentId,
      changeType: input.outcome === "no_change" ? "periodic_no_change" : "substantive",
      reason: input.outcome === "no_change" ? "No change, periodic revision" : comment,
    });
    newRevisionId = opened.revisionId;
  }

  await client.query(
    `INSERT INTO doc.periodic_review (tenant_id, revision_id, outcome, comment, reviewer_user_id, signature_id, resulting_revision_id, next_due_date)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7)`,
    [rev.revisionId, input.outcome, comment === "" ? null : comment, userId, signed.signatureId, newRevisionId ?? null, nextDueDate ?? null],
  );
  const facts = { revisionId: rev.revisionId, documentId: rev.documentId, outcome: input.outcome, newRevisionId: newRevisionId ?? null, nextDueDate: nextDueDate ?? null };
  await appendAuditEvent(client, { action: "doc.periodic_review.completed", recordType: "doc.revision", recordId: rev.revisionId, recordVersion: rev.revisionNo, after: facts });
  await publishEvent(client, { type: "doc.periodic_review.completed", version: 1, payload: facts });
  return {
    ok: true,
    outcome: input.outcome,
    ...(newRevisionId === undefined ? {} : { newRevisionId }),
    ...(nextDueDate === undefined ? {} : { nextDueDate }),
  };
}
