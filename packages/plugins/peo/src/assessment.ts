import { appendAuditEvent, createNotifications, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { attemptsOf, currentUserId, loadAssignment, type AssignmentRow, type AttemptSummary } from "./assignment";
import { isCorrect, loadBank } from "./questions";
import { trainingSettings, type TrainingSettings } from "./settings";

export interface AssessmentView {
  assignmentId: string;
  revisionId: string;
  docNumber: string;
  revisionNo: number;
  status: AssignmentRow["status"];
  dueDate: string;
  mode: "assessment" | "acknowledgement";
  /** Questions without their answers (T-3). */
  questions: { id: string; position: number; kind: "true_false" | "fill_in"; text: string; marks: number }[];
  attempts: AttemptSummary[];
  passMarkPercent: number | null;
  attemptsLeft: number | null;
}

/** What a trainee sees for their own assignment (PEO-REQ-021, 022). Never contains the key. */
export async function getAssessment(client: pg.ClientBase, assignmentId: string): Promise<AssessmentView> {
  const userId = await currentUserId(client);
  const a = await loadAssignment(client, assignmentId);
  if (a.user_id !== userId) throw new Error("permission denied: this is another person's training");
  const settings = await trainingSettings(client);
  const bank = await loadBank(client, a.revision_id);
  const attempts = (await attemptsOf(client, a.id)).map(({ id: _id, ...rest }) => rest);
  const max = settings?.maxAttempts ?? null;
  return {
    assignmentId: a.id,
    revisionId: a.revision_id,
    docNumber: a.doc_number,
    revisionNo: a.revision_no,
    status: a.status,
    dueDate: a.due_date,
    mode: bank.length === 0 ? "acknowledgement" : "assessment",
    questions: bank.map((q) => ({ id: q.id, position: q.position, kind: q.kind, text: q.text, marks: q.marks })),
    attempts,
    passMarkPercent: settings?.passMarkPercent ?? null,
    attemptsLeft: max === null ? null : Math.max(0, max - attempts.filter((t) => t.kind === "assessment").length),
  };
}

export type AttemptResult =
  | { ok: true; attemptNo: number; passed: boolean; score: number | null; maxScore: number | null; percent: number | null }
  | {
      ok: false;
      code: "not_open" | "already_passed" | "attempts_exhausted" | "assessment_required" | "no_questions" | "signature_rejected";
      message: string;
    };

type Refusal = Extract<AttemptResult, { ok: false }>;

/** Common checks for a trainee's attempt; returns the context or a refusal. */
async function prepare(
  client: pg.ClientBase,
  assignmentId: string,
): Promise<{ a: AssignmentRow; settings: TrainingSettings; previous: Awaited<ReturnType<typeof attemptsOf>> } | Refusal> {
  const settings = await trainingSettings(client);
  if (settings === null) throw new Error("training is not configured for this tenant (Q-001)");
  const userId = await currentUserId(client);
  const a = await loadAssignment(client, assignmentId);
  if (a.user_id !== userId) throw new Error("permission denied: this is another person's training");
  if (a.status !== "open") return { ok: false, code: "not_open", message: `training is ${a.status}` };
  const previous = await attemptsOf(client, a.id);
  if (previous.some((t) => t.passed)) return { ok: false, code: "already_passed", message: "already passed; waiting for the trainer" };
  return { a, settings, previous };
}

async function record(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  a: AssignmentRow,
  attemptNo: number,
  credentials: Credentials,
  fields: { kind: "assessment" | "acknowledgement"; answers: unknown; score: number | null; maxScore: number | null; percent: number | null; passMark: number | null; passed: boolean },
): Promise<AttemptResult> {
  const signed = await signRecord(client, verifier, {
    credentials,
    meaning: fields.kind === "assessment" ? "Trained — assessment submitted" : "Read and understood",
    recordType: "peo.assignment",
    recordId: a.id,
    recordVersion: attemptNo,
    content: { assignmentId: a.id, revisionId: a.revision_id, attemptNo, kind: fields.kind, answers: fields.answers },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `INSERT INTO peo.attempt (tenant_id, assignment_id, attempt_no, kind, answers, score, max_score, percent, pass_mark_percent, passed, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [a.id, attemptNo, fields.kind, fields.answers === null ? null : JSON.stringify(fields.answers), fields.score, fields.maxScore, fields.percent, fields.passMark, fields.passed, signed.signatureId],
  );
  await appendAuditEvent(client, {
    action: `peo.training.${fields.kind}`,
    recordType: "peo.assignment",
    recordId: a.id,
    recordVersion: attemptNo,
    after: { revisionId: a.revision_id, revisionNo: a.revision_no, score: fields.score, maxScore: fields.maxScore, percent: fields.percent, passed: fields.passed },
  });
  if (fields.passed) {
    // PEO-REQ-041: trainers (never the trainee) are asked to verify.
    const trainers = await client.query<{ id: string }>(
      `SELECT DISTINCT u.id FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id
         JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = 'peo.training.verify'
        WHERE u.status = 'active' AND u.id <> $1`,
      [a.user_id],
    );
    await createNotifications(client, {
      userIds: trainers.rows.map((t) => t.id),
      kind: "peo.training_to_verify",
      title: `Training to verify: ${a.doc_number} Rev ${String(a.revision_no).padStart(2, "0")}`,
      link: "/training",
      dedupeKey: `peo:verify:${a.id}`,
    });
  }
  return { ok: true, attemptNo, passed: fields.passed, score: fields.score, maxScore: fields.maxScore, percent: fields.percent };
}

/**
 * Submits and grades the trainee's own assessment with an e-signature (PEO-REQ-021). Unanswered questions score 0.
 * Throws while training is not configured.
 */
export async function submitAssessment(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { assignmentId: string; answers: Record<string, unknown>; credentials: Credentials },
): Promise<AttemptResult> {
  const ctx = await prepare(client, input.assignmentId);
  if ("ok" in ctx) return ctx;
  const { a, settings, previous } = ctx;
  if (settings.maxAttempts !== null && previous.length >= settings.maxAttempts) {
    return { ok: false, code: "attempts_exhausted", message: `all ${settings.maxAttempts} attempts used; ask your trainer` };
  }
  const bank = await loadBank(client, a.revision_id);
  if (bank.length === 0) return { ok: false, code: "no_questions", message: "this revision has no assessment; acknowledge it instead" };
  const answers = Object.fromEntries(bank.map((q) => [q.id, input.answers[q.id] ?? null]));
  const maxScore = bank.reduce((n, q) => n + q.marks, 0);
  const score = bank.reduce((n, q) => n + (isCorrect(q, answers[q.id]) ? q.marks : 0), 0);
  const percent = Math.round((score / maxScore) * 10_000) / 100;
  return record(client, verifier, a, previous.length + 1, input.credentials, {
    kind: "assessment",
    answers,
    score,
    maxScore,
    percent,
    passMark: settings.passMarkPercent,
    passed: percent >= settings.passMarkPercent,
  });
}

/** "Read and understood" for a revision without a question bank (PEO-REQ-022), signed by the trainee. */
export async function acknowledgeTraining(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { assignmentId: string; credentials: Credentials },
): Promise<AttemptResult> {
  const ctx = await prepare(client, input.assignmentId);
  if ("ok" in ctx) return ctx;
  const { a, previous } = ctx;
  if ((await loadBank(client, a.revision_id)).length > 0) {
    return { ok: false, code: "assessment_required", message: "this revision has an assessment; take it instead" };
  }
  return record(client, verifier, a, previous.length + 1, input.credentials, {
    kind: "acknowledgement",
    answers: null,
    score: null,
    maxScore: null,
    percent: null,
    passMark: null,
    passed: true,
  });
}
