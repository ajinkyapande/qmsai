import { appendAuditEvent, completeDueItem, createNotifications, publishEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { TRAINING_KIND } from "./assign";
import { attemptsOf, loadAssignment } from "./assignment";
import { requirePermission } from "./permissions";

export type VerifyResult =
  | { ok: true }
  | { ok: false; code: "not_open" | "self_verification" | "not_passed" | "signature_rejected"; message: string };

/**
 * The trainer verifies a passed attempt or acknowledgement with an e-signature (PEO-REQ-023). Completes the assignment,
 * closes its due item and publishes peo.training.completed. Needs peo.training.verify; never the trainee themself.
 */
export async function verifyTraining(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { assignmentId: string; credentials: Credentials },
): Promise<VerifyResult> {
  const userId = await requirePermission(client, "peo.training.verify");
  const a = await loadAssignment(client, input.assignmentId);
  if (a.status !== "open") return { ok: false, code: "not_open", message: `training is ${a.status}` };
  if (a.user_id === userId) return { ok: false, code: "self_verification", message: "another trainer must verify your own training" };
  const passed = (await attemptsOf(client, a.id)).find((t) => t.passed);
  if (passed === undefined) return { ok: false, code: "not_passed", message: "no passed attempt or acknowledgement yet" };
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Training verified",
    recordType: "peo.assignment",
    recordId: a.id,
    recordVersion: passed.attemptNo,
    content: { assignmentId: a.id, attemptId: passed.id, traineeUserId: a.user_id, revisionId: a.revision_id },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `INSERT INTO peo.verification (tenant_id, assignment_id, attempt_id, verifier_user_id, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)`,
    [a.id, passed.id, userId, signed.signatureId],
  );
  await client.query(`UPDATE peo.assignment SET status = 'completed', completed_at = now() WHERE id = $1`, [a.id]);
  await completeDueItem(client, { kind: TRAINING_KIND, recordType: "peo.assignment", recordId: a.id, status: "done" });
  const facts = { assignmentId: a.id, userId: a.user_id, documentId: a.document_id, revisionId: a.revision_id, docNumber: a.doc_number, revisionNo: a.revision_no };
  await appendAuditEvent(client, { action: "peo.training.completed", recordType: "peo.assignment", recordId: a.id, recordVersion: passed.attemptNo, after: facts });
  await publishEvent(client, { type: "peo.training.completed", version: 1, payload: facts });
  await createNotifications(client, {
    userIds: [a.user_id],
    kind: "peo.training_completed",
    title: `Training complete: ${a.doc_number} Rev ${String(a.revision_no).padStart(2, "0")}`,
    link: `/training/${a.id}`,
    dedupeKey: `peo:done:${a.id}`,
  });
  return { ok: true };
}
