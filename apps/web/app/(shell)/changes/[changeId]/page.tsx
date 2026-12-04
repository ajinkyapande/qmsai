import { changeAuditTrail, getChange } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { addChangeActionAction, assessChangeAction, changeWorkflowAction, finishChangeActionAction } from "../../../change-actions";
import { CHANGE_STATUS } from "../labels";

export const dynamic = "force-dynamic";

const STEPS = ["draft", "assessment", "implementation", "closed"] as const;
const KIND = { document: "Document", training: "Training", validation: "Validation", other: "Other" } as Record<string, string>;

function Sign({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** MGT-REQ-002..008: one change with its assessments, actions and sign-offs. */
export default async function ChangePage({ params, searchParams }: { params: Promise<{ changeId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { changeId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    const ch = await getChange(c, changeId);
    const myFunctions = (
      await c.query<{ key: string; name: string }>(
        `SELECT f.key, f.name FROM mgt.function f JOIN kernel.user_role ur ON ur.role_key = f.role_key WHERE ur.user_id = $1 ORDER BY f.name`,
        [user.userId],
      )
    ).rows;
    return {
      ch,
      trail: await changeAuditTrail(c, changeId),
      functionNames: Object.fromEntries((await c.query<{ key: string; name: string }>(`SELECT key, name FROM mgt.function`)).rows.map((f) => [f.key, f.name])),
      initiator: (await c.query<{ name: string }>(`SELECT display_name AS name FROM kernel.app_user WHERE id = $1`, [ch.initiatorUserId])).rows[0]?.name ?? "",
      myFunctions,
      mayAssess: await hasPermission(c, user.userId, "mgt.change.assess"),
      isQaHead: await hasPermission(c, user.userId, "mgt.change.approve"),
      users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
    };
  });
  const { ch } = data;
  const isInitiator = ch.initiatorUserId === user.userId;
  const toAssess = ch.status === "assessment" && data.mayAssess
    ? data.myFunctions.filter((f) => ch.functions.includes(f.key) && !ch.assessments.some((a) => a.functionKey === f.key))
    : [];
  const missing = ch.functions.filter((f) => !ch.assessments.some((a) => a.functionKey === f));
  const openActions = ch.actions.filter((a) => a.status === "open");
  const stepIndex = STEPS.indexOf(ch.status as (typeof STEPS)[number]);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/changes">← Change control</Link></p>
          <h1><span className="docnum">{ch.number}</span> {ch.title}</h1>
          <p>
            <span className={`badge ${ch.status}`}>{CHANGE_STATUS[ch.status]}</span> · {ch.typeName} · raised by {data.initiator} · target {ch.targetDate}
          </p>
        </div>
      </div>
      <Flash error={error} ok={ok} />

      {stepIndex >= 0 ? (
        <ol className="stepper four" aria-label="Change progress">
          {STEPS.map((s, i) => (
            <li key={s} className={`step ${i < stepIndex || ch.status === "closed" ? "done" : ""} ${i === stepIndex && ch.status !== "closed" ? "current" : ""}`}>{CHANGE_STATUS[s]}</li>
          ))}
        </ol>
      ) : null}

      <div className="card">
        <div className="card-head"><h2>Change request</h2></div>
        <dl className="meta">
          <dt>Description</dt><dd>{ch.description}</dd>
          <dt>Reason</dt><dd>{ch.reason}</dd>
          <dt>Impacted processes / clauses</dt><dd>{ch.impacted.join(" · ") || "—"}</dd>
          <dt>Risk assessment</dt><dd>{ch.riskAssessment}</dd>
          <dt>Resources</dt><dd>{ch.resources || "—"}</dd>
          <dt>Assessed by</dt><dd>{ch.functions.map((f) => data.functionNames[f] ?? f).join(", ")}</dd>
          {ch.closureEvidence ? (<><dt>Closure evidence</dt><dd>{ch.closureEvidence}</dd></>) : null}
        </dl>
        {ch.status === "draft" && isInitiator ? (
          <form action={changeWorkflowAction} className="form">
              <input type="hidden" name="changeId" value={ch.changeId} />
              <input type="hidden" name="action" value="submit" />
              <Sign meaning="Change requested" />
              <button type="submit">Submit for impact assessment</button>
            </form>
        ) : null}
        {(ch.status === "draft" || ch.status === "assessment") && isInitiator ? (
          <details>
            <summary className="small">Cancel this change</summary>
            <form action={changeWorkflowAction} className="form">
              <input type="hidden" name="changeId" value={ch.changeId} />
              <input type="hidden" name="action" value="cancel" />
              <label className="field">Reason<input name="reason" required /></label>
              <button type="submit" className="ghost">Cancel change</button>
            </form>
          </details>
        ) : null}
      </div>

      {ch.status !== "draft" && ch.status !== "cancelled" ? (
        <div className="card">
          <div className="card-head">
            <h2>Impact assessment</h2>
            <span className="muted small">{ch.assessments.length} of {ch.functions.length} functions</span>
          </div>
          {ch.assessments.length === 0 ? <p className="muted">No assessment yet.</p> : (
            <div className="scroll-region"><table className="table">
              <thead><tr><th>Function</th><th>Impact on the QMS</th><th>Impact on the device / regulatory status</th><th>Notify authority</th><th>Signed by</th></tr></thead>
              <tbody>
                {ch.assessments.map((a) => (
                  <tr key={a.functionKey}>
                    <td data-label="Function">{a.functionName}</td>
                    <td data-label="QMS">{a.qmsImpact}</td>
                    <td data-label="Device">{a.deviceImpact}{a.comments ? <div className="muted small">{a.comments}</div> : null}</td>
                    <td data-label="Notify authority">{a.authorityNotification ? "Yes" : "No"}</td>
                    <td data-label="Signed by">{a.assessorName}<div className="muted small">{a.assessedAt.toISOString().slice(0, 10)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          {ch.status === "assessment" && missing.length > 0 ? <p className="small muted">Waiting for: {missing.map((f) => data.functionNames[f] ?? f).join(", ")}</p> : null}
        </div>
      ) : null}

      {toAssess.map((f) => (
        <form key={f.key} action={assessChangeAction} className="card form">
          <div className="card-head"><h2>Assess for {f.name}</h2><span className="muted small">signed · cannot be changed later</span></div>
          <input type="hidden" name="changeId" value={ch.changeId} />
          <input type="hidden" name="functionKey" value={f.key} />
          <label className="field">Impact on the QMS (processes, documents, training)<textarea name="qmsImpact" rows={2} required /></label>
          <label className="field">Impact on the device and its regulatory status<textarea name="deviceImpact" rows={2} required /></label>
          <label className="field">Must a regulatory authority or notified body be notified?
            <select name="authorityNotification" defaultValue="no"><option value="no">No</option><option value="yes">Yes</option></select>
          </label>
          <label className="field">Comments<input name="comments" /></label>
          <Sign meaning={`Impact assessed — ${f.key}`} />
          <button type="submit">Sign assessment</button>
        </form>
      ))}

      {ch.status === "assessment" && data.isQaHead ? (
        <div className="card">
          <div className="card-head"><h2>QA disposition</h2>{missing.length > 0 ? <span className="muted small">needs every assessment first</span> : null}</div>
          <form action={changeWorkflowAction} className="form">
            <input type="hidden" name="changeId" value={ch.changeId} />
            <input type="hidden" name="action" value="approve" />
            <Sign meaning="Approved for implementation" />
            <button type="submit">Approve for implementation</button>
          </form>
          <details>
            <summary className="small">Reject</summary>
            <form action={changeWorkflowAction} className="form">
              <input type="hidden" name="changeId" value={ch.changeId} />
              <input type="hidden" name="action" value="reject" />
              <label className="field">Reason<input name="reason" required /></label>
              <Sign meaning="Rejected" />
              <button type="submit" className="ghost">Reject change</button>
            </form>
          </details>
        </div>
      ) : null}

      {ch.status === "implementation" || ch.status === "closed" ? (
        <div className="card">
          <div className="card-head"><h2>Actions</h2><span className="muted small">{openActions.length} open</span></div>
          {ch.actions.length === 0 ? <p className="muted">No actions.</p> : (
            <div className="scroll-region"><table className="table">
              <thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status / evidence</th></tr></thead>
              <tbody>
                {ch.actions.map((a) => {
                  const mayFinish = ch.status === "implementation" && a.status === "open" && (a.ownerUserId === user.userId || data.isQaHead);
                  return (
                    <tr key={a.actionId}>
                      <td data-label="Action">{KIND[a.kind]}: {a.title}{a.docNumber ? <div className="muted small">document {a.docNumber} (completes when a new revision becomes effective)</div> : null}</td>
                      <td data-label="Owner">{a.ownerName}</td>
                      <td data-label="Due">{a.dueDate}</td>
                      <td data-label="Status">
                        {a.status === "open" ? "Open" : a.status === "done" ? "Done" : "Cancelled"}
                        {a.evidence ? <div className="muted small">{a.evidence}</div> : null}
                        {mayFinish ? (
                          <form action={finishChangeActionAction} className="form">
                            <input type="hidden" name="changeId" value={ch.changeId} />
                            <input type="hidden" name="actionId" value={a.actionId} />
                            <input name="evidence" placeholder="Evidence (or reason to cancel)" aria-label={`Evidence for ${a.title}`} required />
                            <button type="submit" name="mode" value="complete">Complete</button>
                            {data.isQaHead ? <button type="submit" name="mode" value="cancel" className="ghost">Cancel</button> : null}
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
          {ch.status === "implementation" && (isInitiator || data.isQaHead) ? (
            <details>
              <summary className="small">Add an action</summary>
              <form action={addChangeActionAction} className="form">
                <input type="hidden" name="changeId" value={ch.changeId} />
                <label className="field">Kind
                  <select name="kind" defaultValue="document">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
                <label className="field">Title<input name="title" required /></label>
                <label className="field">Document number (optional, e.g. RGI-SOP-QA-003)<input name="docNumber" /></label>
                <label className="field">Owner
                  <select name="ownerUserId" defaultValue={user.userId}>{data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                </label>
                <label className="field">Due date<input type="date" name="dueDate" required defaultValue={ch.targetDate} /></label>
                <button type="submit">Add action</button>
              </form>
            </details>
          ) : null}
        </div>
      ) : null}

      {ch.status === "implementation" && data.isQaHead ? (
        <form action={changeWorkflowAction} className="card form">
          <div className="card-head"><h2>Close the change</h2>{openActions.length > 0 ? <span className="muted small">needs every action done or cancelled</span> : null}</div>
          <input type="hidden" name="changeId" value={ch.changeId} />
          <input type="hidden" name="action" value="close" />
          <label className="field">Closure evidence (effectiveness, records)<textarea name="closureEvidence" rows={2} required /></label>
          <Sign meaning="Closed — implementation verified" />
          <button type="submit">Close change</button>
        </form>
      ) : null}

      <details className="card">
        <summary><strong>Audit trail</strong> <span className="muted small">{data.trail.length} events</span></summary>
        <ul className="timeline">
          {data.trail.map((e, i) => (
            <li key={i}>
              {e.action}{e.actorName ? ` · ${e.actorName}` : ""}{e.reason ? ` · ${e.reason}` : ""}
              <div className="when">{e.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
