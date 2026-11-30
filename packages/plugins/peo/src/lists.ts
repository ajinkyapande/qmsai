import { hasPermission } from "@qms/kernel";
import type pg from "pg";

export interface TrainingItem {
  assignmentId: string;
  revisionId: string;
  docNumber: string;
  revisionNo: number;
  dueDate: string;
  overdue: boolean;
  /** "to_do": take the assessment or acknowledge; "awaiting_verification": passed, the trainer signs next. */
  stage: "to_do" | "awaiting_verification";
  attempts: number;
}

const ITEM_SQL = `
  SELECT a.id AS "assignmentId", a.revision_id AS "revisionId", r.doc_number AS "docNumber", r.revision_no AS "revisionNo",
         to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate", a.due_date < current_date AS overdue,
         CASE WHEN EXISTS (SELECT 1 FROM peo.attempt t WHERE t.assignment_id = a.id AND t.passed) THEN 'awaiting_verification' ELSE 'to_do' END AS stage,
         (SELECT count(*)::int FROM peo.attempt t WHERE t.assignment_id = a.id) AS attempts,
         u.display_name AS "traineeName"
    FROM peo.assignment a JOIN peo.revision r ON r.revision_id = a.revision_id JOIN kernel.app_user u ON u.id = a.user_id`;

/** The user's open training, earliest due first (PEO-REQ-040). */
export async function listMyTraining(client: pg.ClientBase, userId: string): Promise<TrainingItem[]> {
  const { rows } = await client.query<TrainingItem & { traineeName: string }>(
    `${ITEM_SQL} WHERE a.user_id = $1 AND a.status = 'open' ORDER BY a.due_date, r.doc_number`,
    [userId],
  );
  return rows.map(({ traineeName: _n, ...item }) => item);
}

/** Passed training waiting for a trainer's verification, excluding the user's own (PEO-REQ-040). Empty without peo.training.verify. */
export async function listVerificationQueue(client: pg.ClientBase, userId: string): Promise<(TrainingItem & { traineeName: string })[]> {
  if (!(await hasPermission(client, userId, "peo.training.verify"))) return [];
  const { rows } = await client.query<TrainingItem & { traineeName: string }>(
    `SELECT * FROM (${ITEM_SQL} WHERE a.status = 'open' AND a.user_id <> $1) q WHERE stage = 'awaiting_verification' ORDER BY "dueDate", "docNumber"`,
    [userId],
  );
  return rows;
}

export interface TrainingRecordRow {
  assignmentId: string;
  traineeName: string;
  status: "open" | "completed" | "cancelled";
  dueDate: string;
  attempts: number;
  bestPercent: number | null;
  completedAt: Date | null;
  verifiedBy: string | null;
}

/** Training record of one revision: who, status, attempts, best score, verified by (PEO-REQ-040). */
export async function revisionTrainingRecord(client: pg.ClientBase, revisionId: string): Promise<TrainingRecordRow[]> {
  const { rows } = await client.query<Omit<TrainingRecordRow, "bestPercent"> & { bestPercent: string | null }>(
    `SELECT a.id AS "assignmentId", u.display_name AS "traineeName", a.status, to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate",
            (SELECT count(*)::int FROM peo.attempt t WHERE t.assignment_id = a.id) AS attempts,
            (SELECT max(t.percent) FROM peo.attempt t WHERE t.assignment_id = a.id) AS "bestPercent",
            a.completed_at AS "completedAt", vu.display_name AS "verifiedBy"
       FROM peo.assignment a JOIN kernel.app_user u ON u.id = a.user_id
       LEFT JOIN peo.verification v ON v.assignment_id = a.id LEFT JOIN kernel.app_user vu ON vu.id = v.verifier_user_id
      WHERE a.revision_id = $1 ORDER BY u.display_name`,
    [revisionId],
  );
  return rows.map((r) => ({ ...r, bestPercent: r.bestPercent === null ? null : Number(r.bestPercent) }));
}
