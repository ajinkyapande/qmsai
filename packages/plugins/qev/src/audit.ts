import { appendAuditEvent, createNotifications, hasPermission, nextNumber, publishEvent, startWorkflow, transition, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { insertCapa } from "./capa";
import { requirePermission } from "./permissions";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const Plan = z.object({
  title: z.string().trim().min(1),
  kind: z.enum(["planned", "for_cause"]),
  scope: z.string().trim().min(1),
  clauses: z.array(z.string().trim().min(1)).default([]),
  plannedDate: date,
  auditorUserId: z.uuid(),
  auditeeDepartment: z.string().trim().min(1),
  auditeeIds: z.array(z.uuid()).min(1, "name at least one auditee"),
});
export type AuditPlan = z.input<typeof Plan>;

async function checkPeople(client: pg.ClientBase, p: z.output<typeof Plan>): Promise<void> {
  // QEV-REQ-011: an auditor never audits their own work.
  if (p.auditeeIds.includes(p.auditorUserId)) throw new Error("the auditor cannot be an auditee (no auditing of one's own work)");
  if (!(await hasPermission(client, p.auditorUserId, "qev.audit.perform"))) throw new Error("the auditor must hold qev.audit.perform (qualified auditor)");
  const active = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = ANY($1) AND status = 'active'`, [p.auditeeIds]);
  if (active.rowCount !== new Set(p.auditeeIds).size) throw new Error("every auditee must be an active user");
}

/** Plans an audit in the programme (QEV-REQ-010, 011). Needs qev.audit.manage. Notifies the auditor. Audited. */
export async function planAudit(client: pg.ClientBase, input: AuditPlan): Promise<{ auditId: string; number: string }> {
  await requirePermission(client, "qev.audit.manage");
  const p = Plan.parse(input);
  const scheme = (await client.query<{ s: string | null }>(`SELECT audit_scheme AS s FROM qev.settings`)).rows[0]?.s ?? null;
  if (scheme === null) throw new Error("internal audits are not configured for this tenant");
  await checkPeople(client, p);
  const number = await nextNumber(client, scheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "qev.audit", recordType: "qev.audit", recordId: id });
  await client.query(
    `INSERT INTO qev.audit (tenant_id, id, number, title, kind, scope, clauses, planned_date, auditor_user_id, auditee_department, auditee_ids, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, number, p.title, p.kind, p.scope, p.clauses, p.plannedDate, p.auditorUserId, p.auditeeDepartment, [...new Set(p.auditeeIds)], wf.id],
  );
  await appendAuditEvent(client, { action: "qev.audit.planned", recordType: "qev.audit", recordId: id, after: { number, ...p } });
  await createNotifications(client, { userIds: [p.auditorUserId], kind: "qev.audit_assigned", title: `Internal audit assigned: ${number} ${p.title}`, link: `/quality/audit/${id}`, dedupeKey: `qev:audit:${id}:auditor` });
  return { auditId: id, number };
}

export type AuditStatus = "planned" | "in_progress" | "reported" | "closed" | "cancelled";
export type Grade = "observation" | "minor_nc" | "major_nc";

export interface AuditView {
  auditId: string;
  number: string;
  title: string;
  kind: "planned" | "for_cause";
  scope: string;
  clauses: string[];
  plannedDate: string;
  auditorUserId: string;
  auditorName: string;
  auditeeDepartment: string;
  auditees: { userId: string; name: string }[];
  status: AuditStatus;
  workflowInstanceId: string;
  reportSummary: string | null;
  items: { itemId: string; question: string; reference: string | null; result: "conforms" | Grade | null; evidence: string | null }[];
  findings: { findingId: string; grade: Grade; description: string; reference: string | null; capaId: string | null; capaNumber: string | null; capaStatus: string | null }[];
}

/** One audit with its checklist and findings (and their CAPAs). Throws for an unknown id (also another tenant's). */
export async function getAudit(client: pg.ClientBase, auditId: string): Promise<AuditView> {
  const { rows } = await client.query<Omit<AuditView, "items" | "findings" | "auditees"> & { auditee_ids: string[] }>(
    `SELECT a.id AS "auditId", a.number, a.title, a.kind, a.scope, a.clauses, to_char(a.planned_date, 'YYYY-MM-DD') AS "plannedDate", a.auditor_user_id AS "auditorUserId",
            u.display_name AS "auditorName", a.auditee_department AS "auditeeDepartment", a.auditee_ids, a.status, a.workflow_instance_id AS "workflowInstanceId",
            a.report_summary AS "reportSummary"
       FROM qev.audit a JOIN kernel.app_user u ON u.id = a.auditor_user_id WHERE a.id = $1`,
    [auditId],
  );
  const a = rows[0];
  if (a === undefined) throw new Error(`unknown audit ${auditId}`);
  const { auditee_ids, ...rest } = a;
  const auditees = (await client.query<{ userId: string; name: string }>(`SELECT id AS "userId", display_name AS name FROM kernel.app_user WHERE id = ANY($1) ORDER BY display_name`, [auditee_ids])).rows;
  const items = await client.query<AuditView["items"][number]>(
    `SELECT id AS "itemId", question, reference, result, evidence FROM qev.audit_item WHERE audit_id = $1 ORDER BY created_at`,
    [auditId],
  );
  const findings = await client.query<AuditView["findings"][number]>(
    `SELECT f.id AS "findingId", f.grade, f.description, f.reference, f.capa_id AS "capaId", c.number AS "capaNumber", c.status AS "capaStatus"
       FROM qev.audit_finding f LEFT JOIN qev.capa c ON c.id = f.capa_id WHERE f.audit_id = $1 ORDER BY f.created_at`,
    [auditId],
  );
  return { ...rest, auditees, items: items.rows, findings: findings.rows };
}

async function asAuditor(client: pg.ClientBase, auditId: string, allowed: AuditStatus[]): Promise<AuditView> {
  const userId = await requirePermission(client, "qev.audit.perform");
  const a = await getAudit(client, auditId);
  if (a.auditorUserId !== userId) throw new Error("only the assigned auditor can do this");
  if (!allowed.includes(a.status)) throw new Error(`the audit is ${a.status.replace("_", " ")}`);
  return a;
}

/** Adds a checklist question (before or during the audit) by the assigned auditor (QEV-REQ-012). */
export async function addChecklistItem(client: pg.ClientBase, input: { auditId: string; question: string; reference?: string }): Promise<string> {
  const a = await asAuditor(client, input.auditId, ["planned", "in_progress"]);
  if (input.question.trim() === "") throw new Error("write the question");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO qev.audit_item (tenant_id, audit_id, question, reference) VALUES (kernel.current_tenant_id(), $1, $2, $3) RETURNING id`,
    [a.auditId, input.question.trim(), input.reference?.trim() || null],
  );
  return (rows as [{ id: string }])[0].id;
}

/** Answers a checklist item during the audit with evidence (QEV-REQ-012). Audited. */
export async function answerChecklistItem(client: pg.ClientBase, input: { itemId: string; result: "conforms" | Grade; evidence: string }): Promise<void> {
  const item = (await client.query<{ audit_id: string }>(`SELECT audit_id FROM qev.audit_item WHERE id = $1`, [input.itemId])).rows[0];
  if (item === undefined) throw new Error(`unknown checklist item ${input.itemId}`);
  const a = await asAuditor(client, item.audit_id, ["in_progress"]);
  const result = z.enum(["conforms", "observation", "minor_nc", "major_nc"]).parse(input.result);
  if (input.evidence.trim() === "") throw new Error("record the evidence seen");
  await client.query(`UPDATE qev.audit_item SET result = $2, evidence = $3 WHERE id = $1`, [input.itemId, result, input.evidence.trim()]);
  await appendAuditEvent(client, { action: "qev.audit.item_answered", recordType: "qev.audit", recordId: a.auditId, after: { itemId: input.itemId, result, evidence: input.evidence.trim() } });
}

/** Records a finding during the audit (QEV-REQ-013). Audited. */
export async function addFinding(client: pg.ClientBase, input: { auditId: string; grade: Grade; description: string; reference?: string }): Promise<string> {
  const a = await asAuditor(client, input.auditId, ["in_progress"]);
  const grade = z.enum(["observation", "minor_nc", "major_nc"]).parse(input.grade);
  if (input.description.trim() === "") throw new Error("describe the finding");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO qev.audit_finding (tenant_id, audit_id, grade, description, reference) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4) RETURNING id`,
    [a.auditId, grade, input.description.trim(), input.reference?.trim() || null],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "qev.audit.finding", recordType: "qev.audit", recordId: a.auditId, after: { findingId: id, grade, description: input.description.trim() } });
  return id;
}

export type AuditAction = "start" | "report" | "close" | "cancel";
export type AuditActionResult = { ok: true; status: AuditStatus; capasRaised: string[] } | { ok: false; code: RefusalCode | "invalid"; message: string };

/**
 * Moves an audit through its workflow (QEV-REQ-011, 013, 014): start (the assigned auditor declares independence),
 * report (summary; every checklist item answered; a CAPA is raised for each minor/major NC finding and the auditees
 * are told), close (QA Head, gated on closed CAPAs), cancel (planned only, reason).
 */
export async function actOnAudit(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { auditId: string; action: AuditAction; signature?: { credentials: { password: string } }; reason?: string; summary?: string },
): Promise<AuditActionResult> {
  const a = await getAudit(client, input.auditId);
  const me = ((await client.query<{ id: string }>(`SELECT current_setting('app.user_id', true) AS id`)).rows as [{ id: string }])[0].id;
  if ((input.action === "start" || input.action === "report") && me !== a.auditorUserId) return { ok: false, code: "permission_denied", message: "only the assigned auditor can do this" };
  const summary = (input.summary ?? "").trim();
  if (input.action === "report") {
    if (summary === "") return { ok: false, code: "invalid", message: "write the audit summary" };
    if (a.items.some((i) => i.result === null)) return { ok: false, code: "invalid", message: "answer every checklist item first" };
  }
  const result = await transition(client, deps, {
    instanceId: a.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content: { number: a.number, title: a.title, scope: a.scope, auditor: a.auditorName, auditees: a.auditees.map((x) => x.name), summary, findings: a.findings.map((f) => ({ grade: f.grade, description: f.description })) },
    recordVersion: 1,
    gateContext: { auditId: a.auditId },
  });
  if (!result.ok) {
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((r): r is string => Boolean(r));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as AuditStatus;
  await client.query(
    `UPDATE qev.audit SET status = $2,
            started_at = CASE WHEN $2 = 'in_progress' THEN now() ELSE started_at END,
            report_summary = CASE WHEN $2 = 'reported' THEN $3 ELSE report_summary END,
            reported_at = CASE WHEN $2 = 'reported' THEN now() ELSE reported_at END,
            closed_at = CASE WHEN $2 = 'closed' THEN now() END
      WHERE id = $1`,
    [a.auditId, status, summary],
  );
  const capasRaised: string[] = [];
  if (status === "reported") {
    for (const f of a.findings.filter((x) => x.grade !== "observation")) {
      const capa = await insertCapa(client, me, {
        kind: "corrective",
        sourceType: "audit",
        sourceRef: a.number,
        problem: f.description,
        department: a.auditeeDepartment,
        ownerUserId: (a.auditees[0] as { userId: string }).userId,
      });
      await client.query(`UPDATE qev.audit_finding SET capa_id = $2 WHERE id = $1`, [f.findingId, capa.capaId]);
      capasRaised.push(capa.number);
    }
    await createNotifications(client, {
      userIds: a.auditees.map((x) => x.userId),
      kind: "qev.audit_reported",
      title: `Audit report issued: ${a.number} (${capasRaised.length} CAPA${capasRaised.length === 1 ? "" : "s"})`,
      link: `/quality/audit/${a.auditId}`,
      dedupeKey: `qev:audit:${a.auditId}:reported`,
    });
  }
  if (status === "closed") await publishEvent(client, { type: "qev.audit.closed", version: 1, payload: { auditId: a.auditId, number: a.number } });
  return { ok: true, status, capasRaised };
}

export interface ProgrammeItem {
  auditId: string;
  number: string;
  title: string;
  kind: "planned" | "for_cause";
  plannedDate: string;
  auditorName: string;
  auditeeDepartment: string;
  status: AuditStatus;
  overdue: boolean;
  findings: { observation: number; minor_nc: number; major_nc: number };
  openCapas: number;
}

/** The audit programme for a year (QEV-REQ-015): status, overdue, findings by grade, open CAPAs. */
export async function auditProgramme(client: pg.ClientBase, year: number): Promise<ProgrammeItem[]> {
  const { rows } = await client.query<Omit<ProgrammeItem, "findings"> & { obs: number; minor: number; major: number }>(
    `SELECT a.id AS "auditId", a.number, a.title, a.kind, to_char(a.planned_date, 'YYYY-MM-DD') AS "plannedDate", u.display_name AS "auditorName",
            a.auditee_department AS "auditeeDepartment", a.status, (a.status = 'planned' AND a.planned_date < current_date) AS overdue,
            (SELECT count(*)::int FROM qev.audit_finding f WHERE f.audit_id = a.id AND f.grade = 'observation') AS obs,
            (SELECT count(*)::int FROM qev.audit_finding f WHERE f.audit_id = a.id AND f.grade = 'minor_nc') AS minor,
            (SELECT count(*)::int FROM qev.audit_finding f WHERE f.audit_id = a.id AND f.grade = 'major_nc') AS major,
            (SELECT count(*)::int FROM qev.audit_finding f JOIN qev.capa c ON c.id = f.capa_id WHERE f.audit_id = a.id AND c.status NOT IN ('closed', 'cancelled')) AS "openCapas"
       FROM qev.audit a JOIN kernel.app_user u ON u.id = a.auditor_user_id
      WHERE extract(year FROM a.planned_date) = $1 ORDER BY a.planned_date, a.number`,
    [year],
  );
  return rows.map(({ obs, minor, major, ...r }) => ({ ...r, findings: { observation: obs, minor_nc: minor, major_nc: major } }));
}
