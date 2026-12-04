import { listComplaints, listMyCustomerTasks, listReports } from "@qms/cus";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { logComplaintAction } from "../../complaint-actions";
import { badge, CHANNEL, COMPLAINT_STATUS, CUSTOMER_TASK, REPORT_STATUS } from "./labels";

export const dynamic = "force-dynamic";

/** CUS-REQ-002, 005, 007: customer tasks, complaint and report registers, the log form. */
export default async function ComplaintsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    tasks: await listMyCustomerTasks(c, user.userId),
    complaints: await listComplaints(c),
    reports: await listReports(c),
    mayLog: await hasPermission(c, user.userId, "cus.complaint.log"),
  }));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Complaints &amp; regulatory reporting</h1>
          <p>Complaint handling and reporting to regulatory authorities (ISO 13485 8.2.2, 8.2.3).</p>
        </div>
        {d.mayLog ? <a className="btn" href="#log">+ Log complaint</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      {d.tasks.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>My tasks</h2></div>
          <ul className="tasks">
            {d.tasks.map((t, i) => (
              <li key={`${t.recordId}-${t.task}-${i}`}>
                <Link href={t.kind === "report" ? `/complaints/reports/${t.recordId}` : t.kind === "notice" ? `/notices/${t.recordId}` : `/complaints/${t.recordId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.number}</span><span className="task-title">{t.detail}</span></span>
                  <span className="task-action">{CUSTOMER_TASK[t.task]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="card">
        <div className="card-head"><h2>Regulatory reports</h2><span className="muted small">{d.reports.filter((r) => r.overdue).length} overdue</span></div>
        {d.reports.length === 0 ? <p className="muted">No regulatory reports.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Report</th><th>Complaint</th><th>Jurisdiction / type</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>
              {d.reports.map((r) => (
                <tr key={r.reportId}>
                  <td data-label="Report"><Link href={`/complaints/reports/${r.reportId}`}>{r.number}</Link></td>
                  <td data-label="Complaint"><Link href={`/complaints/${r.complaintId}`}>{r.complaintNumber}</Link></td>
                  <td data-label="Type">{r.jurisdiction} · {r.typeName}</td>
                  <td data-label="Due">{r.dueOn}</td>
                  <td data-label="Status"><span className={`badge ${r.overdue ? "rag-red" : badge(r.status)}`}>{REPORT_STATUS[r.status]}{r.overdue ? " · overdue" : ""}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <div className="card-head"><h2>Complaints</h2><span className="muted small">{d.complaints.filter((c) => c.status === "open" || c.status === "investigated").length} open</span></div>
        {d.complaints.length === 0 ? <p className="muted">No complaints.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Customer</th><th>Product / lot</th><th>Aware on</th><th>Reportable</th><th>Status</th></tr></thead>
            <tbody>
              {d.complaints.map((c) => (
                <tr key={c.complaintId}>
                  <td data-label="Number"><Link href={`/complaints/${c.complaintId}`}>{c.number}</Link></td>
                  <td data-label="Customer">{c.customer}</td>
                  <td data-label="Product">{c.product}{c.lotRef ? <div className="muted small">lot {c.lotRef}</div> : null}</td>
                  <td data-label="Aware on">{c.awareOn}</td>
                  <td data-label="Reportable">{c.reportable === null ? "not decided" : c.reportable ? "Yes" : "No"}</td>
                  <td data-label="Status"><span className={`badge ${badge(c.status)}`}>{COMPLAINT_STATUS[c.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayLog ? (
        <form action={logComplaintAction} className="card form" id="log">
          <div className="card-head"><h2>Log a complaint</h2></div>
          <div className="form-row">
            <label className="field">Received via<select name="channel" defaultValue="email">{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Customer<input name="customer" required /></label>
            <label className="field">Product<input name="product" required /></label>
            <label className="field">Lot / batch<input name="lotRef" /></label>
          </div>
          <label className="field">Complaint<textarea name="description" rows={3} required /></label>
          <div className="form-row">
            <label className="field">Date of occurrence<input type="date" name="occurredOn" /></label>
            <label className="field">Date we became aware (deadlines count from this)<input type="date" name="awareOn" required defaultValue={today} /></label>
          </div>
          <button type="submit">Log complaint</button>
        </form>
      ) : null}
    </>
  );
}
