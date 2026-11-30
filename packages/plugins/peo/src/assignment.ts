import type pg from "pg";

export interface AssignmentRow {
  id: string;
  revision_id: string;
  user_id: string;
  status: "open" | "completed" | "cancelled";
  due_date: string;
  document_id: string;
  doc_number: string;
  revision_no: number;
}

/** Loads an assignment with its revision facts (locks it for the rest of the transaction). */
export async function loadAssignment(client: pg.ClientBase, assignmentId: string): Promise<AssignmentRow> {
  const { rows } = await client.query<AssignmentRow>(
    `SELECT a.id, a.revision_id, a.user_id, a.status, to_char(a.due_date, 'YYYY-MM-DD') AS due_date,
            r.document_id, r.doc_number, r.revision_no
       FROM peo.assignment a JOIN peo.revision r ON r.revision_id = a.revision_id
      WHERE a.id = $1 FOR UPDATE OF a`,
    [assignmentId],
  );
  const row = rows[0];
  if (row === undefined) throw new Error("training assignment not found");
  return row;
}

export interface AttemptSummary {
  attemptNo: number;
  kind: "assessment" | "acknowledgement";
  score: number | null;
  maxScore: number | null;
  percent: number | null;
  passed: boolean;
  createdAt: Date;
}

export async function attemptsOf(client: pg.ClientBase, assignmentId: string): Promise<(AttemptSummary & { id: string })[]> {
  const { rows } = await client.query<{ id: string; attempt_no: number; kind: AttemptSummary["kind"]; score: number | null; max_score: number | null; percent: string | null; passed: boolean; created_at: Date }>(
    `SELECT id, attempt_no, kind, score, max_score, percent, passed, created_at FROM peo.attempt WHERE assignment_id = $1 ORDER BY attempt_no`,
    [assignmentId],
  );
  return rows.map((r) => ({
    id: r.id,
    attemptNo: r.attempt_no,
    kind: r.kind,
    score: r.score,
    maxScore: r.max_score,
    percent: r.percent === null ? null : Number(r.percent),
    passed: r.passed,
    createdAt: r.created_at,
  }));
}

export async function currentUserId(client: pg.ClientBase): Promise<string> {
  const { rows } = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const id = (rows as [{ id: string | null }])[0].id;
  if (id === null) throw new Error("no signed-in user");
  return id;
}
