import type pg from "pg";

export interface CustomerTask {
  kind: "complaint" | "report" | "notice";
  recordId: string;
  number: string;
  task: "investigate" | "decide_reportability" | "respond" | "close" | "submit_report" | "approve_notice" | "issue_notice" | "follow_up_notice";
  detail: string;
}

/** What the user has to do on complaints and regulatory reports, by permission (CUS-REQ-007). */
export async function listMyCustomerTasks(client: pg.ClientBase, userId: string): Promise<CustomerTask[]> {
  const { rows } = await client.query<CustomerTask>(
    `WITH perms AS (SELECT DISTINCT rp.permission FROM kernel.user_role ur JOIN kernel.role_permission rp ON rp.role_key = ur.role_key WHERE ur.user_id = $1)
     SELECT 'complaint' AS kind, c.id AS "recordId", c.number, 'investigate' AS task, c.product AS detail FROM cus.complaint c
      WHERE c.status = 'open' AND 'cus.complaint.investigate' IN (SELECT permission FROM perms)
     UNION ALL
     SELECT 'complaint', c.id, c.number, 'decide_reportability', c.product FROM cus.complaint c
      WHERE c.status IN ('open', 'investigated') AND c.reportable IS NULL AND 'cus.reportability.decide' IN (SELECT permission FROM perms)
     UNION ALL
     SELECT 'complaint', c.id, c.number, 'respond', c.product FROM cus.complaint c
      WHERE c.status IN ('open', 'investigated') AND c.response_on IS NULL AND 'cus.complaint.investigate' IN (SELECT permission FROM perms)
     UNION ALL
     SELECT 'complaint', c.id, c.number, 'close', c.product FROM cus.complaint c
      WHERE c.status = 'investigated' AND c.reportable IS NOT NULL AND c.response_on IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM cus.report r WHERE r.complaint_id = c.id AND r.status = 'draft')
        AND 'cus.complaint.close' IN (SELECT permission FROM perms)
     UNION ALL
     SELECT 'report', r.id, r.number, 'submit_report', 'due ' || to_char(r.due_on, 'YYYY-MM-DD') FROM cus.report r
      WHERE r.status = 'draft' AND 'cus.report.submit' IN (SELECT permission FROM perms)
     UNION ALL
     SELECT 'notice', n.id, n.number, CASE n.status WHEN 'draft' THEN 'approve_notice' WHEN 'approved' THEN 'issue_notice' ELSE 'follow_up_notice' END, n.products
       FROM cus.notice n
      WHERE (n.status IN ('draft', 'approved') AND 'cus.notice.approve' IN (SELECT permission FROM perms)
             AND EXISTS (SELECT 1 FROM cus.notice_recipient r WHERE r.notice_id = n.id))
         OR (n.status = 'issued' AND 'cus.notice.raise' IN (SELECT permission FROM perms))
     ORDER BY 3, 4`,
    [userId],
  );
  return rows;
}

/** Audit trail of a complaint or report, including its workflow's transitions and signatures (CUS-REQ-007). */
export async function customerHistory(client: pg.ClientBase, recordId: string): Promise<{ at: Date; actorName: string | null; action: string; reason: string | null }[]> {
  const { rows } = await client.query<{ at: Date; actorName: string | null; action: string; reason: string | null }>(
    `SELECT e.occurred_at AS at, u.display_name AS "actorName", e.action, e.reason
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id
      WHERE e.record_id = $1::text
         OR e.record_id IN (SELECT workflow_instance_id::text FROM cus.complaint WHERE id = $1::uuid UNION SELECT workflow_instance_id::text FROM cus.report WHERE id = $1::uuid
                            UNION SELECT workflow_instance_id::text FROM cus.notice WHERE id = $1::uuid)
      ORDER BY e.seq`,
    [recordId],
  );
  return rows;
}
