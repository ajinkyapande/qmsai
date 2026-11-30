import { appendAuditEvent } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Question = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("true_false"), text: z.string().trim().min(1), keyTrue: z.boolean(), marks: z.number().int().min(1) }),
  z.object({
    kind: z.literal("fill_in"),
    text: z.string().trim().min(1),
    accepted: z.array(z.string().trim().min(1)).min(1),
    marks: z.number().int().min(1),
  }),
]);
export type QuestionInput = z.input<typeof Question>;
export type BankQuestion = z.infer<typeof Question> & { id: string; position: number };

const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

async function openRevision(client: pg.ClientBase, revisionId: string): Promise<{ document_id: string; revision_no: number }> {
  const { rows } = await client.query<{ document_id: string; revision_no: number; status: string }>(
    `SELECT document_id, revision_no, status FROM peo.revision WHERE revision_id = $1`,
    [revisionId],
  );
  const rev = rows[0];
  if (rev === undefined) throw new Error("revision not known to training (not approved yet)");
  if (rev.status === "closed") throw new Error("revision is superseded or obsolete");
  return rev;
}

/**
 * Replaces the question bank of a revision (PEO-REQ-020). Refuses duplicate questions (T-4), missing keys (T-1) and any
 * change once someone has attempted the assessment. Needs peo.assessment.author. Audited.
 */
export async function setQuestionBank(client: pg.ClientBase, input: { revisionId: string; questions: QuestionInput[] }): Promise<number> {
  await requirePermission(client, "peo.assessment.author");
  const rev = await openRevision(client, input.revisionId);
  const questions = input.questions.map((q) => Question.parse(q));
  const seen = new Set<string>();
  for (const q of questions) {
    const key = normalize(q.text);
    if (seen.has(key)) throw new Error(`duplicate question: "${q.text}"`);
    seen.add(key);
  }
  const attempted = await client.query(
    `SELECT 1 FROM peo.attempt t JOIN peo.assignment a ON a.id = t.assignment_id WHERE a.revision_id = $1 AND t.kind = 'assessment' LIMIT 1`,
    [input.revisionId],
  );
  if (attempted.rows.length > 0) throw new Error("question bank is locked: trainees have already attempted it");
  await client.query(`DELETE FROM peo.question WHERE revision_id = $1`, [input.revisionId]);
  for (const [i, q] of questions.entries()) {
    await client.query(
      `INSERT INTO peo.question (tenant_id, revision_id, position, kind, text, key_true, accepted, marks)
       VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7)`,
      [input.revisionId, i + 1, q.kind, q.text, q.kind === "true_false" ? q.keyTrue : null, q.kind === "fill_in" ? q.accepted : null, q.marks],
    );
  }
  await appendAuditEvent(client, {
    action: "peo.questions.set",
    recordType: "peo.revision",
    recordId: input.revisionId,
    recordVersion: rev.revision_no,
    after: { questions: questions.length, totalMarks: questions.reduce((n, q) => n + q.marks, 0) },
  });
  return questions.length;
}

/** The full bank with keys, for trainers only (never shown to trainees, T-3). Needs peo.assessment.author. */
export async function getQuestionBank(client: pg.ClientBase, revisionId: string): Promise<BankQuestion[]> {
  await requirePermission(client, "peo.assessment.author");
  return loadBank(client, revisionId);
}

/** Internal: the bank with keys (used for grading). */
export async function loadBank(client: pg.ClientBase, revisionId: string): Promise<BankQuestion[]> {
  const { rows } = await client.query<{ id: string; position: number; kind: "true_false" | "fill_in"; text: string; key_true: boolean | null; accepted: string[] | null; marks: number }>(
    `SELECT id, position, kind, text, key_true, accepted, marks FROM peo.question WHERE revision_id = $1 ORDER BY position`,
    [revisionId],
  );
  return rows.map((r) =>
    r.kind === "true_false"
      ? { id: r.id, position: r.position, kind: r.kind, text: r.text, keyTrue: r.key_true as boolean, marks: r.marks }
      : { id: r.id, position: r.position, kind: r.kind, text: r.text, accepted: r.accepted as string[], marks: r.marks },
  );
}

/** Copies the bank of the previous revision of the same document (PEO-REQ-020). Returns the number of questions. */
export async function copyQuestionBank(client: pg.ClientBase, revisionId: string): Promise<number> {
  await requirePermission(client, "peo.assessment.author");
  const rev = await openRevision(client, revisionId);
  const prev = await client.query<{ revision_id: string }>(
    `SELECT revision_id FROM peo.revision WHERE document_id = $1 AND revision_no < $2 ORDER BY revision_no DESC LIMIT 1`,
    [rev.document_id, rev.revision_no],
  );
  const from = prev.rows[0];
  const bank = from === undefined ? [] : await loadBank(client, from.revision_id);
  // Written as an expression: v8 mis-records the skip path of an `if` here (same workaround as in the kernel).
  return bank.length === 0
    ? Promise.reject(new Error("the previous revision has no question bank to copy"))
    : setQuestionBank(client, { revisionId, questions: bank.map(({ id: _id, position: _p, ...q }) => q) });
}

/** Grades one answer: true/false exactly, fill-in ignoring case and extra spaces. */
export function isCorrect(q: BankQuestion, answer: unknown): boolean {
  if (q.kind === "true_false") return answer === q.keyTrue || answer === String(q.keyTrue);
  return typeof answer === "string" && q.accepted.some((a) => normalize(a) === normalize(answer));
}
