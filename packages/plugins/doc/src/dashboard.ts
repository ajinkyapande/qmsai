import type pg from "pg";

export interface RevisionTask {
  revisionId: string;
  docNumber: string;
  title: string;
  revisionNo: number;
  status: "draft" | "in_review" | "pending_approval" | "effective";
  action: "submit" | "check" | "approve" | "review";
  /** When the revision entered its current status. */
  since: Date;
}

/**
 * Revisions waiting for an action the user may perform (DOC-REQ-098): submitting their own drafts, checking,
 * approving, and periodic reviews due within 30 days or overdue. Mirrors the default workflow's segregation of duties (checker != preparer, approver != preparer
 * and checker); the workflow engine still enforces the rules when the action is taken. Oldest first.
 */
export async function listMyTasks(client: pg.ClientBase, userId: string): Promise<RevisionTask[]> {
  const { rows } = await client.query<{
    id: string;
    doc_number: string;
    title: string;
    revision_no: number;
    status: RevisionTask["status"];
    action: RevisionTask["action"];
    since: Date;
  }>(
    `SELECT r.id, d.doc_number, d.title, r.revision_no, r.status, wi.updated_at AS since,
            CASE r.status WHEN 'draft' THEN 'submit' WHEN 'in_review' THEN 'check' WHEN 'effective' THEN 'review' ELSE 'approve' END AS action
     FROM doc.revision r
     JOIN doc.document d ON d.id = r.document_id
     JOIN kernel.workflow_instance wi ON wi.id = r.workflow_instance_id
     WHERE (r.status = 'draft' AND r.created_by = $1 AND doc.user_may($1, 'doc.revision.author', d.type_code, d.department))
        OR (r.status = 'in_review' AND doc.user_may($1, 'doc.revision.check', d.type_code, d.department) AND NOT EXISTS (
              SELECT 1 FROM kernel.workflow_step st WHERE st.instance_id = wi.id AND st.actor_user_id = $1 AND st.action = 'submit'))
        OR (r.status = 'pending_approval' AND doc.user_may($1, 'doc.revision.approve', d.type_code, d.department) AND NOT EXISTS (
              SELECT 1 FROM kernel.workflow_step st WHERE st.instance_id = wi.id AND st.actor_user_id = $1 AND st.action IN ('submit', 'check')))
        OR (r.status = 'effective' AND r.revision_due_date <= current_date + 30 AND doc.user_may($1, 'doc.revision.review', d.type_code, d.department))
     ORDER BY wi.updated_at, d.doc_number`,
    [userId],
  );
  return rows.map((r) => ({
    revisionId: r.id,
    docNumber: r.doc_number,
    title: r.title,
    revisionNo: r.revision_no,
    status: r.status,
    action: r.action,
    since: r.since,
  }));
}

export interface DocumentStats {
  draft: number;
  inReview: number;
  pendingApproval: number;
  /** Approved, waiting for the effective date or the training gate. */
  approved: number;
  effective: number;
  /** Effective revisions whose periodic review falls within the window (DOC-REQ-044). */
  reviewDueSoon: number;
  /** Effective revisions whose periodic review date has passed (DOC-REQ-044). */
  reviewOverdue: number;
}

/** Revision counts for the dashboard (DOC-REQ-044). */
export async function documentStats(client: pg.ClientBase, options: { dueWithinDays: number }): Promise<DocumentStats> {
  const { rows } = await client.query<DocumentStats>(
    `SELECT count(*) FILTER (WHERE status = 'draft')::int AS "draft",
            count(*) FILTER (WHERE status = 'in_review')::int AS "inReview",
            count(*) FILTER (WHERE status = 'pending_approval')::int AS "pendingApproval",
            count(*) FILTER (WHERE status = 'approved')::int AS "approved",
            count(*) FILTER (WHERE status = 'effective')::int AS "effective",
            count(*) FILTER (WHERE status = 'effective' AND revision_due_date BETWEEN current_date AND current_date + $1::int)::int AS "reviewDueSoon",
            count(*) FILTER (WHERE status = 'effective' AND revision_due_date < current_date)::int AS "reviewOverdue"
     FROM doc.revision`,
    [options.dueWithinDays],
  );
  return (rows as [DocumentStats])[0];
}
