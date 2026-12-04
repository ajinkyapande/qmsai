import { auditProgramme } from "@qms/qev";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { planAuditAction } from "../../../quality-actions";
import { AUDIT_STATUS, statusBadge } from "../labels";

export const dynamic = "force-dynamic";

/** QEV-REQ-010, 015: the audit programme of a year and the planning form. */
export default async function AuditsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; year?: string }> }) {
  const { error, ok, year: y } = await searchParams;
  const year = Number(y ?? new Date().getUTCFullYear());
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    programme: await auditProgramme(c, year),
    mayManage: await hasPermission(c, user.userId, "qev.audit.manage"),
    auditors: (await c.query<{ id: string; name: string }>(
      `SELECT DISTINCT u.id, u.display_name AS name FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id
         JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = 'qev.audit.perform' WHERE u.status = 'active' ORDER BY name`,
    )).rows,
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/quality">← Nonconformance &amp; CAPA</Link></p>
          <h1>Internal audits {year}</h1>
          <p>Audit programme (ISO 13485 8.2.4). Auditors never audit their own work. <Link href={`/quality/audits?year=${year - 1}`}>← {year - 1}</Link> · <Link href={`/quality/audits?year=${year + 1}`}>{year + 1} →</Link></p>
        </div>
        {d.mayManage ? <a className="btn" href="#plan">+ Plan audit</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        {d.programme.length === 0 ? <p className="muted">No audits planned in {year}.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Audit</th><th>Planned</th><th>Auditor</th><th>Status</th><th>Findings</th><th>Open CAPAs</th></tr></thead>
            <tbody>
              {d.programme.map((a) => (
                <tr key={a.auditId}>
                  <td data-label="Number"><Link href={`/quality/audit/${a.auditId}`}>{a.number}</Link></td>
                  <td data-label="Audit">{a.title}<div className="muted small">{a.auditeeDepartment}{a.kind === "for_cause" ? " · for cause" : ""}</div></td>
                  <td data-label="Planned">{a.plannedDate}</td>
                  <td data-label="Auditor">{a.auditorName}</td>
                  <td data-label="Status"><span className={`badge ${a.overdue ? "rag-red" : statusBadge(a.status)}`}>{AUDIT_STATUS[a.status]}{a.overdue ? " · overdue" : ""}</span></td>
                  <td data-label="Findings">{a.findings.major_nc} major · {a.findings.minor_nc} minor · {a.findings.observation} obs.</td>
                  <td data-label="Open CAPAs">{a.openCapas}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayManage ? (
        <form action={planAuditAction} className="card form" id="plan">
          <div className="card-head"><h2>Plan an audit</h2></div>
          <div className="form-row">
            <label className="field">Title<input name="title" required /></label>
            <label className="field">Type<select name="kind" defaultValue="planned"><option value="planned">Planned</option><option value="for_cause">For cause</option></select></label>
            <label className="field">Planned date<input type="date" name="plannedDate" required /></label>
          </div>
          <label className="field">Scope (processes, areas)<input name="scope" required /></label>
          <label className="field">ISO clauses (comma separated)<input name="clauses" placeholder="7.5.1, 8.3" /></label>
          <div className="form-row">
            <label className="field">Auditor (qualified)<select name="auditorUserId">{d.auditors.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="field">Auditee department<input name="auditeeDepartment" required /></label>
          </div>
          <fieldset className="field"><legend>Auditees (the auditor cannot be one of them)</legend>
            <div className="chips">{d.users.map((u) => <label key={u.id} className="chip"><input type="checkbox" name="auditeeIds" value={u.id} /> {u.name}</label>)}</div>
          </fieldset>
          <button type="submit">Plan audit</button>
        </form>
      ) : null}
    </>
  );
}
