import { getCapa, qualityHistory } from "@qms/qev";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../../components/ui";
import { asUser, currentUser } from "../../../../../lib/server";
import { addCapaActionAction, capaStepAction, completeCapaActionAction, rootCauseAction } from "../../../../quality-actions";
import { CAPA_STATUS, statusBadge } from "../../labels";

export const dynamic = "force-dynamic";

const STEPS = ["investigation", "plan_review", "implementation", "effectiveness", "closure_review", "closed"] as const;
const METHOD: Record<string, string> = { "5_why": "5-Why", fishbone: "Fishbone", "5m1e": "5M1E", other: "Other" };

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** QEV-REQ-006..008: one CAPA with root cause, plan, actions, effectiveness check and closure. */
export default async function CapaPage({ params, searchParams }: { params: Promise<{ capaId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { capaId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    c: await getCapa(c, capaId),
    history: await qualityHistory(c, capaId),
    mayWork: await hasPermission(c, user.userId, "qev.capa.work"),
    mayVerify: await hasPermission(c, user.userId, "qev.capa.verify"),
    mayClose: await hasPermission(c, user.userId, "qev.capa.close"),
    delay: (await c.query<{ d: number | null }>(`SELECT effectiveness_delay_days AS d FROM qev.settings`)).rows[0]?.d ?? null,
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const { c } = d;
  const step = STEPS.indexOf(c.status as (typeof STEPS)[number]);
  const hidden = (action: string) => (<><input type="hidden" name="capaId" value={c.capaId} /><input type="hidden" name="action" value={action} /></>);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/quality">← Nonconformance &amp; CAPA</Link></p>
          <h1><span className="docnum">{c.number}</span> {c.problem}</h1>
          <p>
            <span className={`badge ${statusBadge(c.status)}`}>{CAPA_STATUS[c.status]}</span> · {c.kind} · source {c.sourceType.replace("_", " ")}
            {c.ncId ? <> <Link href={`/quality/nc/${c.ncId}`}>{c.sourceRef}</Link></> : c.sourceRef ? ` ${c.sourceRef}` : ""} · owner {c.ownerName}
            {c.checkDue ? ` · effectiveness check ${c.checkDue}` : ""}
          </p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      {step >= 0 ? (
        <ol className="stepper" aria-label="CAPA progress" style={{ gridTemplateColumns: "repeat(6, 1fr)" }}>
          {STEPS.map((s, i) => <li key={s} className={`step ${i < step || c.status === "closed" ? "done" : ""} ${i === step && c.status !== "closed" ? "current" : ""}`}>{CAPA_STATUS[s]}</li>)}
        </ol>
      ) : null}

      <div className="card">
        <div className="card-head"><h2>Root cause</h2></div>
        {c.rootCause ? <p><strong>{METHOD[c.rcaMethod ?? "other"]}:</strong> {c.rootCause}</p> : <p className="muted">Not recorded yet.</p>}
        {c.status === "investigation" && d.mayWork ? (
          <form action={rootCauseAction} className="form">
            <input type="hidden" name="capaId" value={c.capaId} />
            <div className="form-row" style={{ gridTemplateColumns: "200px 1fr" }}>
              <label className="field">Method<select name="method" defaultValue={c.rcaMethod ?? "5_why"}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="field">Root cause<textarea name="rootCause" rows={2} required defaultValue={c.rootCause ?? ""} /></label>
            </div>
            <button type="submit">Save root cause</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Actions</h2><span className="muted small">{c.actions.filter((a) => a.status === "open").length} open</span></div>
        {c.actions.length === 0 ? <p className="muted">No actions planned.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status / evidence</th></tr></thead>
            <tbody>
              {c.actions.map((a) => (
                <tr key={a.actionId}>
                  <td data-label="Action">{a.description}</td>
                  <td data-label="Owner">{a.ownerName}</td>
                  <td data-label="Due">{a.dueDate}</td>
                  <td data-label="Status">
                    {a.status === "done" ? <>Done<div className="muted small">{a.evidence}</div></> : "Open"}
                    {a.status === "open" && c.status === "implementation" && (a.ownerUserId === user.userId || d.mayVerify) ? (
                      <form action={completeCapaActionAction} className="form">
                        <input type="hidden" name="capaId" value={c.capaId} />
                        <input type="hidden" name="actionId" value={a.actionId} />
                        <input name="evidence" placeholder="Evidence" aria-label={`Evidence for ${a.description}`} required />
                        <button type="submit">Complete</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {(c.status === "investigation" || c.status === "implementation") && d.mayWork ? (
          <details>
            <summary className="small">Add an action</summary>
            <form action={addCapaActionAction} className="form">
              <input type="hidden" name="capaId" value={c.capaId} />
              <label className="field">Action<input name="description" required /></label>
              <div className="form-row">
                <label className="field">Owner<select name="ownerUserId" defaultValue={c.ownerUserId}>{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
                <label className="field">Due date<input type="date" name="dueDate" required /></label>
              </div>
              <button type="submit">Add action</button>
            </form>
          </details>
        ) : null}
      </div>

      {c.status === "investigation" && d.mayWork ? (
        <form action={capaStepAction} className="card form">
          {hidden("submit_plan")}
          <div className="card-head"><h2>Submit the plan</h2><span className="muted small">needs a root cause and at least one action</span></div>
          <button type="submit">Submit plan for QA review</button>
        </form>
      ) : null}

      {c.status === "plan_review" && d.mayVerify ? (
        <div className="card">
          <div className="card-head"><h2>Plan review</h2></div>
          <form action={capaStepAction} className="form">
            {hidden("approve_plan")}
            <Pw meaning="CAPA plan approved" />
            <button type="submit">Approve plan</button>
          </form>
          <details>
            <summary className="small">Return to investigation</summary>
            <form action={capaStepAction} className="form">
              {hidden("return_plan")}
              <label className="field">Reason<input name="reason" required /></label>
              <button type="submit" className="ghost">Return plan</button>
            </form>
          </details>
        </div>
      ) : null}

      {c.status === "implementation" && d.mayWork ? (
        <form action={capaStepAction} className="card form">
          {hidden("complete")}
          <div className="card-head"><h2>Implementation complete</h2><span className="muted small">needs every action done</span></div>
          {d.delay === null ? <label className="field">Date of the effectiveness check<input type="date" name="checkDue" required /></label> : <p className="muted small">The effectiveness check will be due {d.delay} days from today.</p>}
          <button type="submit">Mark implementation complete</button>
        </form>
      ) : null}

      {c.status === "effectiveness" && d.mayVerify ? (
        <div className="card">
          <div className="card-head"><h2>Effectiveness check</h2><span className="muted small">due {c.checkDue}</span></div>
          <form action={capaStepAction} className="form">
            {hidden("effective")}
            <label className="field">Evidence of effectiveness<textarea name="note" rows={2} required /></label>
            <Pw meaning="CAPA effective" />
            <button type="submit">Confirm effective</button>
          </form>
          <details>
            <summary className="small">Not effective — re-open</summary>
            <form action={capaStepAction} className="form">
              {hidden("not_effective")}
              <label className="field">Why not effective<input name="reason" required /></label>
              <Pw meaning="CAPA not effective" />
              <button type="submit" className="ghost">Re-open CAPA</button>
            </form>
          </details>
        </div>
      ) : null}

      {c.effectivenessNote ? <div className="card"><div className="card-head"><h2>Effectiveness</h2></div><p>{c.effectivenessNote}</p></div> : null}

      {c.status === "closure_review" && d.mayClose ? (
        <form action={capaStepAction} className="card form">
          {hidden("close")}
          <div className="card-head"><h2>Close</h2></div>
          <Pw meaning="CAPA closed" />
          <button type="submit">Close CAPA</button>
        </form>
      ) : null}

      {(c.status === "investigation" || c.status === "plan_review") && d.mayVerify ? (
        <details className="card">
          <summary className="small">Cancel this CAPA</summary>
          <form action={capaStepAction} className="form">
            {hidden("cancel")}
            <label className="field">Reason<input name="reason" required /></label>
            <button type="submit" className="ghost">Cancel CAPA</button>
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
