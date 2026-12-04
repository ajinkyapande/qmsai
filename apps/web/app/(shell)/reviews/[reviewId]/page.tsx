import { getReview, REVIEW_OUTPUTS } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { compileAction, notesAction, outputAction, reviewActionAction, reviewStepAction } from "../../../review-actions";

export const dynamic = "force-dynamic";

/** MGT-REQ-032..034: one management review — pack a–l, decisions a–d, actions, minutes, closure. */
export default async function ReviewPage({ params, searchParams }: { params: Promise<{ reviewId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { reviewId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    r: await getReview(c, reviewId),
    mayPrepare: await hasPermission(c, user.userId, "mgt.review.prepare"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const { r } = d;
  const editing = r.status === "planned" && d.mayPrepare;
  const isChair = r.chairUserId === user.userId;
  const missing = r.inputs.filter((i) => i.lines.length === 0 && i.notes === null).map((i) => i.clause);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/reviews">← Management review</Link></p>
          <h1><span className="docnum">{r.number}</span> {r.title}</h1>
          <p>{r.status} · meeting {r.plannedDate} · period {r.periodFrom} to {r.periodTo} · chair {r.chairName}{r.attendees.length > 0 ? ` · attendees ${r.attendees.join(", ")}` : ""}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />

      <div className="card">
        <div className="card-head">
          <h2>Review pack — inputs (ISO 13485 5.6.2)</h2>
          {editing ? (
            <form action={compileAction}><input type="hidden" name="reviewId" value={r.reviewId} /><button type="submit" className="ghost">Compile from all modules</button></form>
          ) : null}
        </div>
        {r.status === "planned" && missing.length > 0 ? <p className="small muted">Without data or a note: {missing.join(", ")}</p> : null}
        {r.inputs.map((i) => (
          <div key={i.clause} className="section">
            <h3><span className="section-num">{i.clause})</span>{i.title}</h3>
            {i.lines.length === 0 ? <p className="muted small">No data from the modules.</p> : (
              <ul>{i.lines.map((l, k) => <li key={k}><span className="muted small">{l.source}:</span> {l.text}</li>)}</ul>
            )}
            {i.notes ? <p><strong>Notes:</strong> {i.notes}</p> : null}
            {editing ? (
              <form action={notesAction} className="form">
                <input type="hidden" name="reviewId" value={r.reviewId} />
                <input type="hidden" name="clause" value={i.clause} />
                <input name="notes" defaultValue={i.notes ?? ""} placeholder="Notes (required when there is no data)" aria-label={`Notes for input ${i.clause}`} />
                <button type="submit" className="ghost">Save note</button>
              </form>
            ) : null}
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-head"><h2>Decisions — outputs (ISO 13485 5.6.3)</h2></div>
        {r.outputs.length === 0 ? <p className="muted">No decisions yet.</p> : r.outputs.map((o) => (
          <div key={o.outputId} className="section">
            <h3><span className="section-num">{o.clause})</span>{o.decision}</h3>
            <p className="muted small">{o.title}</p>
            {o.actions.length > 0 ? (
              <div className="scroll-region"><table className="table">
                <thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead>
                <tbody>
                  {o.actions.map((a) => (
                    <tr key={a.actionId}>
                      <td data-label="Action">{a.description}</td>
                      <td data-label="Owner">{a.ownerName}</td>
                      <td data-label="Due">{a.dueDate}</td>
                      <td data-label="Status">
                        {a.status === "done" ? `Done: ${a.evidence}` : "Open"}
                        {a.status === "open" && r.status === "held" && (a.ownerUserId === user.userId || d.mayPrepare) ? (
                          <form action={reviewActionAction} className="form">
                            <input type="hidden" name="reviewId" value={r.reviewId} />
                            <input type="hidden" name="actionId" value={a.actionId} />
                            <input name="evidence" placeholder="Evidence" aria-label={`Evidence for ${a.description}`} required />
                            <button type="submit" className="ghost">Complete</button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : null}
            {(r.status === "planned" || r.status === "held") && d.mayPrepare ? (
              <details>
                <summary className="small">Add an action</summary>
                <form action={reviewActionAction} className="form">
                  <input type="hidden" name="reviewId" value={r.reviewId} />
                  <input type="hidden" name="outputId" value={o.outputId} />
                  <label className="field">Action<input name="description" required /></label>
                  <div className="form-row">
                    <label className="field">Owner<select name="ownerUserId">{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
                    <label className="field">Due<input type="date" name="dueDate" required /></label>
                  </div>
                  <button type="submit">Add action</button>
                </form>
              </details>
            ) : null}
          </div>
        ))}
        {editing ? (
          <form action={outputAction} className="form">
            <input type="hidden" name="reviewId" value={r.reviewId} />
            <div className="form-row" style={{ gridTemplateColumns: "1fr 2fr" }}>
              <label className="field">Output<select name="clause">{Object.entries(REVIEW_OUTPUTS).map(([k, v]) => <option key={k} value={k}>{k}) {v}</option>)}</select></label>
              <label className="field">Decision<input name="decision" required /></label>
            </div>
            <button type="submit">Record decision</button>
          </form>
        ) : null}
      </div>

      {r.minutes ? <div className="card"><div className="card-head"><h2>Minutes</h2></div><p style={{ whiteSpace: "pre-wrap" }}>{r.minutes}</p></div> : null}

      {r.status === "planned" && isChair ? (
        <form action={reviewStepAction} className="card form">
          <input type="hidden" name="reviewId" value={r.reviewId} />
          <input type="hidden" name="action" value="hold" />
          <div className="card-head"><h2>Approve the minutes</h2><span className="muted small">the pack and decisions are then frozen</span></div>
          <label className="field">Minutes<textarea name="minutes" rows={4} required /></label>
          <label className="field">Password — e-signature “Management review minutes approved”<input type="password" name="password" autoComplete="current-password" required /></label>
          <button type="submit">Approve minutes</button>
        </form>
      ) : null}
      {r.status === "held" && d.mayPrepare ? (
        <form action={reviewStepAction} className="card form">
          <input type="hidden" name="reviewId" value={r.reviewId} />
          <input type="hidden" name="action" value="close" />
          <div className="card-head"><h2>Close the review</h2><span className="muted small">after every action is done</span></div>
          <button type="submit">Close review</button>
        </form>
      ) : null}
      {editing ? (
        <details className="card">
          <summary className="small">Cancel this review</summary>
          <form action={reviewStepAction} className="form">
            <input type="hidden" name="reviewId" value={r.reviewId} />
            <input type="hidden" name="action" value="cancel" />
            <label className="field">Reason<input name="reason" required /></label>
            <button type="submit" className="ghost">Cancel review</button>
          </form>
        </details>
      ) : null}
    </>
  );
}
