import { customerHistory, getNotice } from "@qms/cus";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { acknowledgementAction, authorityAction, fillFromTraceabilityAction, noticeStepAction, recipientAction } from "../../../complaint-actions";
import { badge } from "../../complaints/labels";
import { NOTICE_KIND, NOTICE_STATUS } from "../labels";

export const dynamic = "force-dynamic";

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** CUS-REQ-011..014: one notice with distribution list, approval, issue, follow-up and closure. */
export default async function NoticePage({ params, searchParams }: { params: Promise<{ noticeId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { noticeId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    n: await getNotice(c, noticeId),
    history: await customerHistory(c, noticeId),
    mayRaise: await hasPermission(c, user.userId, "cus.notice.raise"),
    mayApprove: await hasPermission(c, user.userId, "cus.notice.approve"),
  }));
  const { n } = d;
  const hidden = (action: string) => (<><input type="hidden" name="noticeId" value={n.noticeId} /><input type="hidden" name="action" value={action} /></>);
  const answered = n.recipients.filter((r) => r.acknowledgedOn !== null || r.justification !== null).length;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/notices">← Advisory notices &amp; recall</Link></p>
          <h1><span className="docnum">{n.number}</span> {NOTICE_KIND[n.kind]}: {n.products}</h1>
          <p><span className={`badge ${badge(n.status)}`}>{NOTICE_STATUS[n.status]}</span>{n.issuedOn ? ` · issued ${n.issuedOn}` : ""} · raised by {n.raisedByName} · {answered} of {n.recipients.length} recipients answered</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Reason</dt><dd>{n.reason}</dd>
          <dt>Lots</dt><dd>{n.lots.join(", ") || "—"}</dd>
          <dt>Action required</dt><dd>{n.customerAction}</dd>
          {n.complaintRef ? (<><dt>Complaint</dt><dd>{n.complaintRef}</dd></>) : null}
          {n.effectiveness ? (<><dt>Effectiveness</dt><dd>{n.effectiveness}</dd></>) : null}
        </dl>
      </div>

      <div className="card">
        <div className="card-head"><h2>Distribution list</h2></div>
        {n.recipients.length === 0 ? <p className="muted">No recipients yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Customer</th><th>Contact</th><th>Quantity</th><th>Acknowledgement</th></tr></thead>
            <tbody>
              {n.recipients.map((r) => (
                <tr key={r.recipientId}>
                  <td data-label="Customer">{r.customer}</td>
                  <td data-label="Contact">{r.contact}</td>
                  <td data-label="Quantity">{r.quantity ?? "—"}</td>
                  <td data-label="Acknowledgement">
                    {r.acknowledgedOn ? `${r.acknowledgedOn}${r.response ? `: ${r.response}` : ""}` : r.justification ? `No acknowledgement: ${r.justification}` : "—"}
                    {n.status === "draft" && d.mayRaise ? (
                      <form action={recipientAction}><input type="hidden" name="noticeId" value={n.noticeId} /><input type="hidden" name="removeId" value={r.recipientId} /><button type="submit" className="ghost">Remove</button></form>
                    ) : null}
                    {n.status === "issued" && d.mayRaise && r.acknowledgedOn === null && r.justification === null ? (
                      <form action={acknowledgementAction} className="form">
                        <input type="hidden" name="noticeId" value={n.noticeId} />
                        <input type="hidden" name="recipientId" value={r.recipientId} />
                        <input type="date" name="acknowledgedOn" aria-label={`Acknowledged on, ${r.customer}`} />
                        <input name="response" placeholder="Response (e.g. stock quarantined)" aria-label={`Response, ${r.customer}`} />
                        <input name="justification" placeholder="…or why no acknowledgement" aria-label={`Justification, ${r.customer}`} />
                        <button type="submit" className="ghost">Record</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {n.status === "draft" && d.mayRaise && n.lots.length > 0 ? (
          <form action={fillFromTraceabilityAction} className="form">
            <input type="hidden" name="noticeId" value={n.noticeId} />
            <button type="submit" className="ghost">Fill from traceability (customers that received lot {n.lots.join(", ")})</button>
          </form>
        ) : null}
        {n.status === "draft" && d.mayRaise ? (
          <form action={recipientAction} className="form">
            <input type="hidden" name="noticeId" value={n.noticeId} />
            <div className="form-row">
              <label className="field">Customer<input name="customer" required /></label>
              <label className="field">Contact<input name="contact" required /></label>
              <label className="field">Quantity supplied<input name="quantity" /></label>
            </div>
            <button type="submit">Add recipient</button>
          </form>
        ) : null}
      </div>

      {(n.status === "approved" || n.status === "issued" || n.authorities.length > 0) ? (
        <div className="card">
          <div className="card-head"><h2>Authorities notified</h2></div>
          {n.authorities.length === 0 ? <p className="muted">None recorded.</p> : (
            <ul className="timeline">{n.authorities.map((a, i) => <li key={i}>{a.authority} · {a.reference}<div className="when">{a.notifiedOn}</div></li>)}</ul>
          )}
          {(n.status === "approved" || n.status === "issued") && d.mayRaise ? (
            <form action={authorityAction} className="form">
              <input type="hidden" name="noticeId" value={n.noticeId} />
              <div className="form-row">
                <label className="field">Authority / representative<input name="authority" required /></label>
                <label className="field">Notified on<input type="date" name="notifiedOn" required /></label>
                <label className="field">Reference<input name="reference" required /></label>
              </div>
              <button type="submit">Record notification</button>
            </form>
          ) : null}
        </div>
      ) : null}

      {n.status === "draft" && d.mayApprove ? (
        <form action={noticeStepAction} className="card form">{hidden("approve")}<div className="card-head"><h2>Approve</h2></div><Pw meaning="Advisory notice approved" /><button type="submit">Approve notice</button></form>
      ) : null}
      {n.status === "approved" && d.mayApprove ? (
        <form action={noticeStepAction} className="card form">{hidden("issue")}<div className="card-head"><h2>Issue</h2></div><label className="field">Issued on<input type="date" name="issuedOn" required /></label><Pw meaning="Advisory notice issued" /><button type="submit">Issue notice</button></form>
      ) : null}
      {n.status === "issued" && d.mayApprove ? (
        <form action={noticeStepAction} className="card form">{hidden("close")}<div className="card-head"><h2>Close</h2><span className="muted small">every recipient answered</span></div><label className="field">Effectiveness summary<textarea name="effectiveness" rows={2} required /></label><Pw meaning="Advisory notice closed" /><button type="submit">Close notice</button></form>
      ) : null}
      {n.status === "draft" && d.mayApprove ? (
        <details className="card"><summary className="small">Cancel this notice</summary><form action={noticeStepAction} className="form">{hidden("cancel")}<label className="field">Reason<input name="reason" required /></label><button type="submit" className="ghost">Cancel notice</button></form></details>
      ) : null}

      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">{d.history.map((h, i) => <li key={i}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}{h.reason ? ` · ${h.reason}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>)}</ul>
      </details>
    </>
  );
}
