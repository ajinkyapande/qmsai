import { getProject, traceability } from "@qms/ddv";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { approveItemAction, changeAction, inputAction, outputAction, projectStepAction, recordAction } from "../../../design-actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { planning: "Planning", development: "In development", completed: "Completed", cancelled: "Cancelled" };
const day = (d: Date) => d.toISOString().slice(0, 10);

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}
function Result() {
  return <label className="field">Result<select name="passed" defaultValue="yes"><option value="yes">Pass</option><option value="no">Fail</option></select></label>;
}

/** DDV-REQ-002..012: the design file of one project. */
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { projectId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    p: await getProject(c, projectId),
    trace: await traceability(c, projectId),
    manage: await hasPermission(c, user.userId, "ddv.manage"),
    review: await hasPermission(c, user.userId, "ddv.review"),
    approve: await hasPermission(c, user.userId, "ddv.approve"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const { p } = d;
  const hid = <input type="hidden" name="projectId" value={p.projectId} />;
  const planning = p.status === "planning";
  const developing = p.status === "development";
  const editable = planning || developing;
  const approvedInputs = p.inputs.filter((i) => i.status === "approved");
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/design">← Design projects</Link></p>
          <h1><span className="docnum">{p.number}</span> {p.name}</h1>
          <p>{STATUS[p.status]} · manager {p.managerName} · {p.intendedUse}{p.riskFileRef ? ` · risk file ${p.riskFileRef}` : ""}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />

      <div className="card">
        <div className="card-head"><h2>Design plan</h2></div>
        <ol>{p.plan.stages.map((s) => <li key={s.name}>{s.name}{s.reviewPoint ? <span className="badge rag-amber">review point</span> : null}</li>)}</ol>
        <p className="small">Responsibilities: {p.plan.responsibilities} · Resources: {p.plan.resources}</p>
        {planning && d.approve ? <form action={projectStepAction} className="form">{hid}<input type="hidden" name="action" value="approve_plan" /><Pw meaning="Design plan approved" /><button type="submit">Approve plan and start development</button></form> : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Design inputs</h2><span className="muted small">{approvedInputs.length} approved</span></div>
        {p.inputs.length === 0 ? <p className="muted">None yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Ref</th><th>Requirement</th><th>Source</th><th>Status</th><th>Outputs</th><th>Verification</th></tr></thead>
            <tbody>
              {p.inputs.map((i) => (
                <tr key={i.inputId} className={i.status === "superseded" ? "muted" : ""}>
                  <td data-label="Ref">{i.ref}<div className="muted small">{i.kind.replace("_", " ")}</div></td>
                  <td data-label="Requirement">{i.requirement}</td>
                  <td data-label="Source">{i.source}</td>
                  <td data-label="Status">
                    {i.status}
                    {i.status === "draft" && d.approve && editable ? <form action={approveItemAction} className="form">{hid}<input type="hidden" name="kind" value="input" /><input type="hidden" name="id" value={i.inputId} /><input type="password" name="password" placeholder="Password" aria-label="Password" required /><button type="submit" className="ghost">Approve</button></form> : null}
                  </td>
                  <td data-label="Outputs">{i.outputRefs.join(", ") || "—"}</td>
                  <td data-label="Verification">{i.verification ? <span className={`badge ${i.verification.passed ? "rag-green" : "rag-red"}`}>{i.verification.passed ? "passed" : "failed"}</span> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {editable && d.manage ? (
          <form action={inputAction} className="form">
            {hid}
            <div className="form-row">
              <label className="field">Ref<input name="ref" placeholder="IN-1" required /></label>
              <label className="field">Type<select name="kind"><option value="functional">Functional / performance</option><option value="regulatory">Regulatory</option><option value="standard">Standard</option><option value="risk">Risk output</option><option value="earlier_design">Earlier design</option><option value="other">Other</option></select></label>
              <label className="field">Source<input name="source" required /></label>
            </div>
            <label className="field">Requirement<input name="requirement" required /></label>
            <button type="submit" className="ghost">Add input</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Design outputs</h2></div>
        {p.outputs.length === 0 ? <p className="muted">None yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Ref</th><th>Description</th><th>Document</th><th>Acceptance criteria</th><th>Covers</th><th>Status</th></tr></thead>
            <tbody>
              {p.outputs.map((o) => (
                <tr key={o.outputId} className={o.status === "superseded" ? "muted" : ""}>
                  <td data-label="Ref">{o.ref}</td><td data-label="Description">{o.description}</td><td data-label="Document">{o.documentRef}</td><td data-label="Acceptance">{o.acceptanceCriteria}</td><td data-label="Covers">{o.covers.join(", ")}</td>
                  <td data-label="Status">
                    {o.status}
                    {o.status === "draft" && d.approve && editable ? <form action={approveItemAction} className="form">{hid}<input type="hidden" name="kind" value="output" /><input type="hidden" name="id" value={o.outputId} /><input type="password" name="password" placeholder="Password" aria-label="Password" required /><button type="submit" className="ghost">Approve</button></form> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {editable && d.manage && approvedInputs.length > 0 ? (
          <form action={outputAction} className="form">
            {hid}
            <div className="form-row">
              <label className="field">Ref<input name="ref" placeholder="OUT-1" required /></label>
              <label className="field">Document<input name="documentRef" required /></label>
            </div>
            <label className="field">Description<input name="description" required /></label>
            <label className="field">Acceptance criteria<input name="acceptanceCriteria" required /></label>
            <fieldset className="field"><legend>Covers (approved inputs)</legend>{approvedInputs.map((i) => <label key={i.inputId}><input type="checkbox" name="covers" value={i.inputId} /> {i.ref}</label>)}</fieldset>
            <button type="submit" className="ghost">Add output</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Traceability</h2></div>
        {d.trace.length === 0 ? <p className="muted">No approved inputs yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Input</th><th>Requirement</th><th>Outputs</th><th>Verification</th></tr></thead>
            <tbody>{d.trace.map((t) => <tr key={t.input}><td data-label="Input">{t.input}</td><td data-label="Requirement">{t.requirement}</td><td data-label="Outputs">{t.outputs.join(", ") || "—"}</td><td data-label="Verification">{t.verification}</td></tr>)}</tbody>
          </table></div>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h2>Reviews, verification, validation, transfer</h2></div>
        <ul className="timeline">
          {p.reviews.map((r, i) => <li key={`r${i}`}><strong>Review — {r.stage}</strong>: {r.decision === "proceed" ? "proceed" : "actions required"} · {r.findings} <span className="muted small">({r.participants.join(", ")}; signed by {r.recordedByName} {day(r.recordedAt)})</span></li>)}
          {p.verifications.map((v, i) => <li key={`v${i}`}><strong>Verification {v.inputRef}</strong>: {v.passed ? "passed" : "failed"} · {v.method} · {v.reportRef} <span className="muted small">(sample: {v.sampleRationale}; {v.recordedByName}, {v.performedOn})</span></li>)}
          {p.validations.map((v, i) => <li key={`a${i}`}><strong>Validation</strong>: {v.passed ? "passed" : "failed"} · {v.representativeProduct} <span className="muted small">(why: {v.rationale}{v.evaluationRef ? `; evaluation ${v.evaluationRef}` : ""}; {v.recordedByName}, {v.performedOn})</span></li>)}
          {p.transfers.map((t, i) => <li key={`t${i}`}><strong>Transfer — {t.item}</strong>: {t.passed ? "passed" : "not passed"} · {t.notes} <span className="muted small">({t.recordedByName} {day(t.recordedAt)})</span></li>)}
        </ul>
        {developing && d.review ? (
          <>
            <form action={recordAction} className="form">
              {hid}<input type="hidden" name="kind" value="review" />
              <h3>Record a design review</h3>
              <div className="form-row">
                <label className="field">Stage<select name="stage">{p.plan.stages.map((s) => <option key={s.name}>{s.name}</option>)}</select></label>
                <label className="field">Decision<select name="decision"><option value="proceed">Proceed</option><option value="actions_required">Actions required</option></select></label>
              </div>
              <fieldset className="field"><legend>Participants</legend>{d.users.map((u) => <label key={u.id}><input type="checkbox" name="participants" value={u.id} /> {u.name}</label>)}</fieldset>
              <label className="field">Findings<input name="findings" required /></label>
              <Pw meaning="Design review" /><button type="submit" className="ghost">Sign review</button>
            </form>
            {approvedInputs.length > 0 ? (
              <form action={recordAction} className="form">
                {hid}<input type="hidden" name="kind" value="verification" />
                <h3>Record a verification</h3>
                <div className="form-row">
                  <label className="field">Input<select name="inputId">{approvedInputs.map((i) => <option key={i.inputId} value={i.inputId}>{i.ref}</option>)}</select></label>
                  <label className="field">Method<input name="method" required /></label>
                  <label className="field">Acceptance criteria<input name="criteria" required /></label>
                </div>
                <label className="field">Rationale for the sample size<input name="sampleRationale" required /></label>
                <div className="form-row">
                  <label className="field">Protocol<input name="protocolRef" required /></label>
                  <label className="field">Report<input name="reportRef" required /></label>
                  <label className="field">Date<input type="date" name="performedOn" required /></label>
                  <Result />
                </div>
                <label className="field">Summary<input name="summary" required /></label>
                <Pw meaning="Design verification" /><button type="submit" className="ghost">Sign verification</button>
              </form>
            ) : null}
            <form action={recordAction} className="form">
              {hid}<input type="hidden" name="kind" value="validation" />
              <h3>Record the design validation</h3>
              <div className="form-row">
                <label className="field">Representative product<input name="representativeProduct" required /></label>
                <label className="field">Why this product<input name="rationale" required /></label>
                <label className="field">Clinical / performance evaluation (optional)<input name="evaluationRef" /></label>
              </div>
              <div className="form-row">
                <label className="field">Report<input name="reportRef" required /></label>
                <label className="field">Date<input type="date" name="performedOn" required /></label>
                <Result />
              </div>
              <label className="field">Summary<input name="summary" required /></label>
              <Pw meaning="Design validation" /><button type="submit" className="ghost">Sign validation</button>
            </form>
          </>
        ) : null}
        {developing && d.manage ? (
          <form action={recordAction} className="form">
            {hid}<input type="hidden" name="kind" value="transfer" />
            <h3>Record a design-transfer item</h3>
            <div className="form-row"><label className="field">Item<input name="item" required /></label><Result /></div>
            <label className="field">Notes<input name="notes" required /></label>
            <Pw meaning="Design transfer" /><button type="submit" className="ghost">Sign transfer item</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Design changes</h2></div>
        {p.changes.length === 0 ? <p className="muted">None.</p> : (
          <ul className="timeline">
            {p.changes.map((c) => (
              <li key={c.changeId}>
                <strong>Change {c.seq}</strong> ({c.status}): {c.description} · significance: {c.significance} · delivered product: {c.effectDelivered} · risk: {c.effectRisk}{c.needsVerification ? " · re-verify" : ""}{c.needsValidation ? " · re-validate" : ""}{c.changeRef ? ` · ${c.changeRef}` : ""}
                {c.decisionReason ? <div className="small">{c.decidedByName}: {c.decisionReason}</div> : null}
                {c.status === "proposed" && d.approve ? (
                  <form action={changeAction} className="form">
                    {hid}<input type="hidden" name="changeId" value={c.changeId} />
                    <div className="form-row"><label className="field">Decision<select name="decision"><option value="approved">Approve</option><option value="rejected">Reject</option></select></label><label className="field">Reason<input name="reason" required /></label></div>
                    <Pw meaning="Design change decision" /><button type="submit" className="ghost">Sign decision</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {(developing || p.status === "completed") && d.manage ? (
          <form action={changeAction} className="form">
            {hid}
            <h3>Propose a design change</h3>
            <label className="field">Description<input name="description" required /></label>
            <div className="form-row">
              <label className="field">Significance<input name="significance" required /></label>
              <label className="field">Effect on product already delivered<input name="effectDelivered" required /></label>
              <label className="field">Effect on risk<input name="effectRisk" required /></label>
            </div>
            <div className="form-row">
              <label className="field">Re-verification needed<select name="needsVerification"><option value="yes">Yes</option><option value="no">No</option></select></label>
              <label className="field">Re-validation needed<select name="needsValidation"><option value="no">No</option><option value="yes">Yes</option></select></label>
              <label className="field">Change-control number (optional)<input name="changeRef" /></label>
            </div>
            <button type="submit" className="ghost">Propose change</button>
          </form>
        ) : null}
      </div>

      {developing && d.approve ? (
        <form action={projectStepAction} className="card form">
          {hid}<input type="hidden" name="action" value="complete" />
          <div className="card-head"><h2>Complete the design project</h2></div>
          <p className="small">Needs: every approved input covered and verified, a passing validation, a proceed review at each review point, passed transfer items and no open change.</p>
          <Pw meaning="Design project completed" /><button type="submit">Complete project</button>
        </form>
      ) : null}
      {editable && d.manage ? <details className="card"><summary className="small">Cancel this project</summary><form action={projectStepAction} className="form">{hid}<input type="hidden" name="action" value="cancel" /><label className="field">Reason<input name="reason" required /></label><button type="submit" className="ghost">Cancel project</button></form></details> : null}
    </>
  );
}
