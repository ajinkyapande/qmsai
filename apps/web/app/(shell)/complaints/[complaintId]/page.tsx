import { customerHistory, getComplaint } from "@qms/cus";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { complaintStepAction, customerResponseAction, reportabilityAction } from "../../../complaint-actions";
import { badge, CHANNEL, COMPLAINT_STATUS, REPORT_STATUS } from "../labels";

export const dynamic = "force-dynamic";

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** CUS-REQ-003, 004, 006: one complaint with investigation, reportability, reports, response and closure. */
export default async function ComplaintPage({ params, searchParams }: { params: Promise<{ complaintId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { complaintId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    x: await getComplaint(c, complaintId),
    batch: await (async () => {
      const lot = (await getComplaint(c, complaintId)).lotRef;
      return lot === null ? null : ((await c.query<{ id: string; status: string }>(`SELECT id, status FROM ops.batch WHERE number = $1`, [lot])).rows[0] ?? null);
    })(),
    history: await customerHistory(c, complaintId),
    mayInvestigate: await hasPermission(c, user.userId, "cus.complaint.investigate"),
    mayClose: await hasPermission(c, user.userId, "cus.complaint.close"),
    mayDecide: await hasPermission(c, user.userId, "cus.reportability.decide"),
    questions: (await c.query<{ key: string; text: string }>(`SELECT key, text FROM cus.screening_question WHERE active ORDER BY position`)).rows,
    types: (await c.query<{ key: string; jurisdiction: string; name: string; deadline_days: number }>(`SELECT key, jurisdiction, name, deadline_days FROM cus.report_type ORDER BY jurisdiction, name`)).rows,
  }));
  const { x } = d;
  const active = x.status === "open" || x.status === "investigated";
  const hidden = (action: string) => (<><input type="hidden" name="complaintId" value={x.complaintId} /><input type="hidden" name="action" value={action} /></>);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/complaints">← Complaints</Link></p>
          <h1><span className="docnum">{x.number}</span> {x.product}</h1>
          <p><span className={`badge ${badge(x.status)}`}>{COMPLAINT_STATUS[x.status]}</span> · {x.customer} · via {CHANNEL[x.channel]} · aware on {x.awareOn} · logged by {x.loggedByName}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Complaint</dt><dd>{x.description}</dd>
          <dt>Lot / occurred</dt><dd>{x.lotRef ?? "—"} · {x.occurredOn ?? "—"}{d.batch ? <> · <Link href={`/production/${d.batch.id}`}>batch record ({d.batch.status.replace("_", " ")})</Link></> : null}</dd>
          {x.investigated !== null ? (<><dt>Investigation</dt><dd>{x.investigated ? `Investigated — ${x.rcaMethod}: ${x.rootCause}` : `Not investigated: ${x.investigationNote}`}</dd></>) : null}
          {x.externalParty ? (<><dt>External party informed</dt><dd>{x.externalParty}</dd></>) : null}
          {x.capaRef ? (<><dt>CAPA</dt><dd>{x.capaRef}</dd></>) : null}
          {x.reportable !== null ? (<><dt>Reportable</dt><dd>{x.reportable ? "Yes" : "No"} — {x.reportabilityRationale}</dd></>) : null}
          {x.responseOn ? (<><dt>Customer response</dt><dd>{x.responseOn}: {x.responseSummary}</dd></>) : null}
        </dl>
      </div>

      {x.reports.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>Regulatory reports</h2></div>
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Report</th><th>Jurisdiction / type</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>
              {x.reports.map((r) => (
                <tr key={r.reportId}>
                  <td data-label="Report"><Link href={`/complaints/reports/${r.reportId}`}>{r.number}</Link></td>
                  <td data-label="Type">{r.jurisdiction} · {r.typeName}</td>
                  <td data-label="Due">{r.dueOn}</td>
                  <td data-label="Status"><span className={`badge ${badge(r.status)}`}>{REPORT_STATUS[r.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      ) : null}

      {x.status === "open" && d.mayInvestigate ? (
        <form action={complaintStepAction} className="card form">
          <div className="card-head"><h2>Investigation</h2></div>
          {hidden("investigate")}
          <label className="field">Investigated?<select name="investigated" defaultValue="yes"><option value="yes">Yes</option><option value="no">No — justify below</option></select></label>
          <label className="field">Justification if not investigated<input name="note" /></label>
          <div className="form-row" style={{ gridTemplateColumns: "200px 1fr" }}>
            <label className="field">Root-cause method<select name="rcaMethod" defaultValue="5_why"><option value="5_why">5-Why</option><option value="fishbone">Fishbone</option><option value="5m1e">5M1E</option><option value="other">Other</option></select></label>
            <label className="field">Root cause<input name="rootCause" /></label>
          </div>
          <label className="field">External party informed (e.g. outsourced sterilizer)<input name="externalParty" /></label>
          <label className="field">Related CAPA number<input name="capaRef" placeholder="RGI-CAPA-…" /></label>
          <Pw meaning="Complaint investigated" />
          <button type="submit">Sign investigation</button>
        </form>
      ) : null}

      {active && x.reportable === null && d.mayDecide ? (
        <form action={reportabilityAction} className="card form">
          <div className="card-head"><h2>Reportability decision</h2><span className="muted small">deadlines count from {x.awareOn}</span></div>
          <input type="hidden" name="complaintId" value={x.complaintId} />
          {d.questions.map((q) => (
            <label key={q.key} className="field">{q.text}<select name={`q_${q.key}`} defaultValue="no"><option value="no">No</option><option value="yes">Yes</option></select></label>
          ))}
          <label className="field">Reportable?<select name="reportable" defaultValue="no"><option value="no">No</option><option value="yes">Yes</option></select></label>
          <fieldset className="field"><legend>Report to (if reportable)</legend>
            <div className="chips">{d.types.map((t) => <label key={t.key} className="chip"><input type="checkbox" name="reportTypes" value={t.key} /> {t.jurisdiction} · {t.name} ({t.deadline_days} days)</label>)}</div>
          </fieldset>
          <label className="field">Rationale<textarea name="rationale" rows={2} required /></label>
          <Pw meaning="Reportability decided" />
          <button type="submit">Sign decision</button>
        </form>
      ) : null}

      {active && d.mayInvestigate ? (
        <form action={customerResponseAction} className="card form">
          <div className="card-head"><h2>Response to the customer</h2></div>
          <input type="hidden" name="complaintId" value={x.complaintId} />
          <div className="form-row" style={{ gridTemplateColumns: "200px 1fr" }}>
            <label className="field">Date<input type="date" name="respondedOn" required defaultValue={x.responseOn ?? ""} /></label>
            <label className="field">Summary<input name="summary" required defaultValue={x.responseSummary ?? ""} /></label>
          </div>
          <button type="submit">Record response</button>
        </form>
      ) : null}

      {x.status === "investigated" && d.mayClose ? (
        <form action={complaintStepAction} className="card form">
          {hidden("close")}
          <div className="card-head"><h2>Close</h2><span className="muted small">needs the decision, submitted reports and the response</span></div>
          <Pw meaning="Complaint closed" />
          <button type="submit">Close complaint</button>
        </form>
      ) : null}

      {x.status === "open" && d.mayClose ? (
        <details className="card">
          <summary className="small">Cancel (logged in error)</summary>
          <form action={complaintStepAction} className="form">
            {hidden("cancel")}
            <label className="field">Reason<input name="reason" required /></label>
            <button type="submit" className="ghost">Cancel complaint</button>
          </form>
        </details>
      ) : null}

      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">{d.history.map((h, i) => <li key={i}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}{h.reason ? ` · ${h.reason}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>)}</ul>
      </details>
    </>
  );
}
