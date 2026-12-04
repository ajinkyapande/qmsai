import { listCapas, listMyQualityTasks, listNcs } from "@qms/qev";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { raiseCapaAction, raiseNcAction } from "../../quality-actions";
import { CAPA_STATUS, NC_STATUS, STAGE, statusBadge, TASK } from "./labels";

export const dynamic = "force-dynamic";

/** QEV-REQ-002, 006, 009: quality tasks, NCR and CAPA registers, raise forms. */
export default async function QualityPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    tasks: await listMyQualityTasks(c, user.userId),
    ncs: await listNcs(c),
    capas: await listCapas(c),
    mayRaiseNc: await hasPermission(c, user.userId, "qev.nc.raise"),
    mayRaiseCapa: await hasPermission(c, user.userId, "qev.capa.raise"),
    severities: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM qev.severity ORDER BY name`)).rows,
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nonconformance &amp; CAPA</h1>
          <p>Control of nonconforming product and corrective / preventive action (ISO 13485 8.3, 8.5.2, 8.5.3).</p>
        </div>
        <span>
          <Link className="btn ghost" href="/quality/audits">Internal audits</Link>{" "}
          {d.mayRaiseNc ? <a className="btn" href="#raise-nc">+ Raise NCR</a> : null}
        </span>
      </div>
      <Flash error={error} ok={ok} />
      {d.tasks.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>My quality tasks</h2></div>
          <ul className="tasks">
            {d.tasks.map((t, i) => (
              <li key={`${t.recordId}-${t.task}-${i}`}>
                <Link href={`/quality/${t.kind}/${t.recordId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.number}</span><span className="task-title">{t.detail}</span></span>
                  <span className="task-action">{TASK[t.task]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="card">
        <div className="card-head"><h2>Nonconformance reports</h2><span className="muted small">{d.ncs.filter((n) => n.status !== "closed" && n.status !== "cancelled").length} open</span></div>
        {d.ncs.length === 0 ? <p className="muted">No NCRs.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Product / lot</th><th>Stage</th><th>Severity</th><th>Status</th><th>Raised</th></tr></thead>
            <tbody>
              {d.ncs.map((n) => (
                <tr key={n.ncId}>
                  <td data-label="Number"><Link href={`/quality/nc/${n.ncId}`}>{n.number}</Link></td>
                  <td data-label="Product">{n.product}{n.lotRef ? <div className="muted small">lot {n.lotRef}</div> : null}</td>
                  <td data-label="Stage">{STAGE[n.stage]}</td>
                  <td data-label="Severity">{n.severityName}</td>
                  <td data-label="Status"><span className={`badge ${statusBadge(n.status)}`}>{NC_STATUS[n.status]}</span></td>
                  <td data-label="Raised">{n.createdAt.toISOString().slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <div className="card-head"><h2>CAPAs</h2><span className="muted small">{d.capas.filter((c) => c.overdue).length} overdue</span></div>
        {d.capas.length === 0 ? <p className="muted">No CAPAs.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Problem</th><th>Source</th><th>Owner</th><th>Status</th></tr></thead>
            <tbody>
              {d.capas.map((c) => (
                <tr key={c.capaId}>
                  <td data-label="Number"><Link href={`/quality/capa/${c.capaId}`}>{c.number}</Link><div className="muted small">{c.kind}</div></td>
                  <td data-label="Problem">{c.problem}</td>
                  <td data-label="Source">{c.sourceType.replace("_", " ")}{c.sourceRef ? ` · ${c.sourceRef}` : ""}</td>
                  <td data-label="Owner">{c.ownerName}{c.department ? <div className="muted small">{c.department}</div> : null}</td>
                  <td data-label="Status"><span className={`badge ${c.overdue ? "rag-red" : statusBadge(c.status)}`}>{CAPA_STATUS[c.status]}{c.overdue ? " · overdue" : ""}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayRaiseNc ? (
        <form action={raiseNcAction} className="card form" id="raise-nc">
          <div className="card-head"><h2>Raise a nonconformance</h2></div>
          <label className="field">What is wrong<textarea name="description" rows={2} required /></label>
          <div className="form-row">
            <label className="field">Stage<select name="stage" defaultValue="in_process">{Object.entries(STAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Product<input name="product" required /></label>
            <label className="field">Lot / batch<input name="lotRef" /></label>
            <label className="field">Quantity<input name="quantity" /></label>
          </div>
          <div className="form-row">
            <label className="field">Department<input name="department" /></label>
            <label className="field">Severity<select name="severityCode">{d.severities.map((v) => <option key={v.code} value={v.code}>{v.name}</option>)}</select></label>
            <label className="field">Supplier (if supplier-related)<input name="supplierRef" /></label>
          </div>
          <button type="submit">Raise NCR</button>
        </form>
      ) : null}
      {d.mayRaiseCapa ? (
        <details className="card">
          <summary><strong>Raise a CAPA</strong> <span className="muted small">not from an NCR — use the NCR page for those</span></summary>
          <form action={raiseCapaAction} className="form">
            <div className="form-row">
              <label className="field">Kind<select name="kind" defaultValue="corrective"><option value="corrective">Corrective</option><option value="preventive">Preventive</option></select></label>
              <label className="field">Source<select name="sourceType" defaultValue="other"><option value="complaint">Complaint</option><option value="audit">Audit</option><option value="data_analysis">Data analysis</option><option value="other">Other</option></select></label>
              <label className="field">Source reference<input name="sourceRef" /></label>
            </div>
            <label className="field">Problem statement<textarea name="problem" rows={2} required /></label>
            <div className="form-row">
              <label className="field">Owner<select name="ownerUserId">{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="field">Department<input name="department" /></label>
            </div>
            <button type="submit">Raise CAPA</button>
          </form>
        </details>
      ) : null}
    </>
  );
}
