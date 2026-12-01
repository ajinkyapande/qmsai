import { customerHistory, getReport } from "@qms/cus";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../../components/ui";
import { asUser, currentUser } from "../../../../../lib/server";
import { fscaAction, reportStepAction } from "../../../../complaint-actions";
import { badge, REPORT_STATUS } from "../../labels";

export const dynamic = "force-dynamic";

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** CUS-REQ-005: one regulatory report with submission, acknowledgement, FSCA and closure. */
export default async function ReportPage({ params, searchParams }: { params: Promise<{ reportId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { reportId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    r: await getReport(c, reportId),
    history: await customerHistory(c, reportId),
    maySubmit: await hasPermission(c, user.userId, "cus.report.submit"),
  }));
  const { r } = d;
  const hidden = (action: string) => (<><input type="hidden" name="reportId" value={r.reportId} /><input type="hidden" name="action" value={action} /></>);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/complaints">← Complaints</Link> · <Link href={`/complaints/${r.complaintId}`}>{r.complaintNumber}</Link></p>
          <h1><span className="docnum">{r.number}</span> {r.jurisdiction} · {r.typeName}</h1>
          <p><span className={`badge ${r.overdue ? "rag-red" : badge(r.status)}`}>{REPORT_STATUS[r.status]}{r.overdue ? " · overdue" : ""}</span> · due {r.dueOn}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Submitted</dt><dd>{r.submittedOn ? `${r.submittedOn} · reference ${r.authorityRef}` : "—"}</dd>
          <dt>Proof of submission</dt><dd>{r.proof ?? "—"}</dd>
          <dt>Acknowledged</dt><dd>{r.acknowledgedOn ?? "—"}</dd>
          <dt>Field safety corrective action</dt><dd>{r.fsca ?? "—"}</dd>
        </dl>
      </div>
      {d.maySubmit && r.status === "draft" ? (
        <form action={reportStepAction} className="card form">
          {hidden("submit")}
          <div className="card-head"><h2>Submit</h2></div>
          <div className="form-row">
            <label className="field">Submitted on<input type="date" name="submittedOn" required /></label>
            <label className="field">Authority reference<input name="authorityRef" required /></label>
          </div>
          <label className="field">Proof of submission (receipt, e-mail, portal record)<input name="proof" required /></label>
          <Pw meaning="Regulatory report submitted" />
          <button type="submit">Sign submission</button>
        </form>
      ) : null}
      {d.maySubmit && r.status === "submitted" ? (
        <form action={reportStepAction} className="card form">
          {hidden("acknowledge")}
          <div className="card-head"><h2>Acknowledgement</h2></div>
          <label className="field">Acknowledged on<input type="date" name="acknowledgedOn" required /></label>
          <button type="submit">Record acknowledgement</button>
        </form>
      ) : null}
      {d.maySubmit && r.status !== "closed" ? (
        <details className="card">
          <summary><strong>Field safety corrective action</strong></summary>
          <form action={fscaAction} className="form">
            <input type="hidden" name="reportId" value={r.reportId} />
            <label className="field">FSCA taken<textarea name="fsca" rows={2} required defaultValue={r.fsca ?? ""} /></label>
            <button type="submit">Save FSCA</button>
          </form>
        </details>
      ) : null}
      {d.maySubmit && (r.status === "submitted" || r.status === "acknowledged") ? (
        <form action={reportStepAction} className="card form">
          {hidden("close")}
          <div className="card-head"><h2>Close</h2></div>
          <Pw meaning="Regulatory report closed" />
          <button type="submit">Close report</button>
        </form>
      ) : null}
      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">{d.history.map((h, i) => <li key={i}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>)}</ul>
      </details>
    </>
  );
}
