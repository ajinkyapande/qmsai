import type pg from "pg";

export interface QualityTask {
  kind: "nc" | "capa" | "audit";
  recordId: string;
  number: string;
  task: "evaluate" | "disposition" | "close" | "investigate" | "review_plan" | "do_action" | "check_effectiveness" | "close_capa" | "conduct_audit" | "close_audit";
  detail: string;
}

/** What the user has to do on NCRs and CAPAs (QEV-REQ-009), by permission and ownership. */
export async function listMyQualityTasks(client: pg.ClientBase, userId: string): Promise<QualityTask[]> {
  const { rows } = await client.query<QualityTask>(
    `WITH perms AS (SELECT DISTINCT rp.permission FROM kernel.user_role ur JOIN kernel.role_permission rp ON rp.role_key = ur.role_key WHERE ur.user_id = $1)
     SELECT 'nc' AS kind, n.id AS "recordId", n.number,
            CASE n.status WHEN 'open' THEN 'evaluate' WHEN 'evaluated' THEN 'disposition' ELSE 'close' END AS task, n.product AS detail
       FROM qev.nc n JOIN qev.severity v ON v.tenant_id = n.tenant_id AND v.code = n.severity_code
      WHERE (n.status = 'open' AND 'qev.nc.evaluate' IN (SELECT permission FROM perms))
         OR (n.status = 'evaluated' AND 'qev.nc.disposition' IN (SELECT permission FROM perms) AND v.disposition_permission IN (SELECT permission FROM perms))
         OR (n.status = 'dispositioned' AND 'qev.nc.close' IN (SELECT permission FROM perms))
     UNION ALL
     SELECT 'capa', c.id, c.number,
            CASE c.status WHEN 'investigation' THEN 'investigate' WHEN 'plan_review' THEN 'review_plan' WHEN 'effectiveness' THEN 'check_effectiveness' ELSE 'close_capa' END,
            c.problem
       FROM qev.capa c
      WHERE (c.status = 'investigation' AND c.owner_user_id = $1)
         OR (c.status = 'plan_review' AND 'qev.capa.verify' IN (SELECT permission FROM perms))
         OR (c.status = 'effectiveness' AND c.check_due <= current_date AND 'qev.capa.verify' IN (SELECT permission FROM perms))
         OR (c.status = 'closure_review' AND 'qev.capa.close' IN (SELECT permission FROM perms))
     UNION ALL
     SELECT 'capa', c.id, c.number, 'do_action', a.description
       FROM qev.capa_action a JOIN qev.capa c ON c.id = a.capa_id
      WHERE a.owner_user_id = $1 AND a.status = 'open' AND c.status = 'implementation'
     UNION ALL
     SELECT 'audit', au.id, au.number, CASE WHEN au.status = 'reported' THEN 'close_audit' ELSE 'conduct_audit' END, au.title
       FROM qev.audit au
      WHERE (au.status IN ('planned', 'in_progress') AND au.auditor_user_id = $1)
         OR (au.status = 'reported' AND 'qev.audit.manage' IN (SELECT permission FROM perms)
             AND NOT EXISTS (SELECT 1 FROM qev.audit_finding f JOIN qev.capa c2 ON c2.id = f.capa_id WHERE f.audit_id = au.id AND c2.status NOT IN ('closed', 'cancelled')))
     ORDER BY 3, 4`,
    [userId],
  );
  return rows;
}

/** Audit trail of an NCR, CAPA or internal audit, including its workflow's transitions and signatures (QEV-REQ-009). */
export async function qualityHistory(client: pg.ClientBase, recordId: string): Promise<{ at: Date; actorName: string | null; action: string; reason: string | null }[]> {
  const { rows } = await client.query<{ at: Date; actorName: string | null; action: string; reason: string | null }>(
    `SELECT e.occurred_at AS at, u.display_name AS "actorName", e.action, e.reason
       FROM kernel.audit_event e LEFT JOIN kernel.app_user u ON u.id = e.actor_user_id
      WHERE e.record_id = $1::text
         OR e.record_id IN (SELECT workflow_instance_id::text FROM qev.nc WHERE id = $1::uuid UNION SELECT workflow_instance_id::text FROM qev.capa WHERE id = $1::uuid
                            UNION SELECT workflow_instance_id::text FROM qev.audit WHERE id = $1::uuid)
      ORDER BY e.seq`,
    [recordId],
  );
  return rows;
}
