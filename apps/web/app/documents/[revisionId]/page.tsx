import { DOC_REVISION_WORKFLOW, getRevision, linkWarnings, revisionHistory, type RevisionView } from "@qms/doc";
import { asUser, currentUser } from "../../../lib/server";
import { revisionAction, saveSectionAction, startRevisionAction } from "../../actions";

export const dynamic = "force-dynamic";

const rev2 = (n: number) => String(n).padStart(2, "0");

function asText(contentType: string, content: unknown): string {
  if (content === null || content === undefined) return "";
  if (contentType === "list") return (content as string[]).join("\n");
  if (contentType === "procedure") return (content as { number: string; text: string }[]).map((s) => `${s.number} ${s.text}`).join("\n");
  return String(content);
}

/** Workflow state used for available actions: effective revisions sit in the workflow's "approved" state. */
function workflowState(rev: RevisionView): string | null {
  if (["draft", "in_review", "pending_approval", "approved"].includes(rev.status)) return rev.status;
  return rev.status === "effective" ? "approved" : null;
}

export default async function RevisionPage({
  params,
  searchParams,
}: {
  params: Promise<{ revisionId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { revisionId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    const rev = await getRevision(c, revisionId);
    return {
      rev,
      history: await revisionHistory(c, rev.documentId),
      warnings: await linkWarnings(c, revisionId),
      signatures: (
        await c.query<{ meaning: string; display_name: string; signed_at: Date; reason: string | null }>(
          `SELECT s.meaning, u.display_name, s.signed_at, s.reason FROM kernel.signature s JOIN kernel.app_user u ON u.id = s.user_id
           WHERE s.record_type = 'doc.revision' AND s.record_id = $1 ORDER BY s.signed_at`,
          [revisionId],
        )
      ).rows,
      steps: (
        await c.query<{ seq: number; action: string; from_state: string; to_state: string; display_name: string; reason: string | null; occurred_at: Date }>(
          `SELECT st.seq, st.action, st.from_state, st.to_state, u.display_name, st.reason, st.occurred_at
           FROM kernel.workflow_step st JOIN kernel.app_user u ON u.id = st.actor_user_id
           WHERE st.instance_id = $1 ORDER BY st.seq`,
          [rev.workflowInstanceId],
        )
      ).rows,
      openRevision: (
        await c.query(`SELECT 1 FROM doc.revision WHERE document_id = $1 AND status IN ('draft','in_review','pending_approval','approved')`, [rev.documentId])
      ).rowCount,
    };
  });
  const { rev } = data;
  const state = workflowState(rev);
  const actions = state === null ? [] : DOC_REVISION_WORKFLOW.transitions.filter((t) => t.from.includes(state));
  const today = new Date().toISOString().slice(0, 10);
  const editable = rev.status === "draft" && rev.authoringMode === "structured";

  return (
    <>
      <p><a href="/">← Master list</a> · signed in as <strong>{user.displayName}</strong></p>
      {error ? <div className="error">{error}</div> : null}
      {ok ? <div className="ok">{ok}</div> : null}
      <div className="card">
        <h2 style={{ margin: 0 }}>{rev.docNumber} · Rev {rev2(rev.revisionNo)}</h2>
        <div>{rev.title}</div>
        <p>
          <span className="status">{rev.status.replace("_", " ")}</span> · {rev.typeCode}
          {rev.department ? ` · ${rev.department}` : ""} · change: {rev.changeType.replace(/_/g, " ")}
          {rev.reason ? ` — “${rev.reason}”` : ""} · training required: {rev.trainingRequired ? "yes" : "no"}
          {rev.effectiveDate ? ` · effective ${rev.effectiveDate}` : ""}
          {rev.revisionDueDate ? ` · revision due ${rev.revisionDueDate}` : ""}
        </p>
        {data.warnings.map((w) => <div key={w} className="error">{w}</div>)}
      </div>

      {rev.authoringMode === "structured" ? (
        <div className="card">
          <h3>Sections {editable ? <span className="muted">(draft — editable)</span> : <span className="muted">(read only)</span>}</h3>
          {rev.templateSections.map((s) => {
            const value = rev.sections[s.key];
            return (
              <div key={s.key} id={`s-${s.key}`} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
                <strong>{s.number}. {s.heading}</strong>{" "}
                <span className="muted">
                  {s.contentType === "procedure" ? "one step per line: 7.1.1 text" : s.contentType === "list" ? "one item per line" : "text"}
                  {s.required ? " · required" : ""}
                </span>
                {editable ? (
                  <form action={saveSectionAction}>
                    <input type="hidden" name="revisionId" value={rev.revisionId} />
                    <input type="hidden" name="sectionKey" value={s.key} />
                    <input type="hidden" name="contentType" value={s.contentType} />
                    <input type="hidden" name="lockVersion" value={rev.lockVersion} />
                    <textarea name="value" defaultValue={asText(s.contentType, value?.content)} />
                    <div className="row">
                      {s.allowNa ? (
                        <label style={{ flexDirection: "row", gap: 6 }}>
                          <input type="checkbox" name="notApplicable" defaultChecked={value?.notApplicable ?? false} /> Not applicable
                        </label>
                      ) : null}
                      <button type="submit">Save section</button>
                      {value === undefined ? <span className="muted">not filled yet</span> : null}
                    </div>
                  </form>
                ) : (
                  <pre style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>
                    {value === undefined ? "—" : value.notApplicable ? "NA" : asText(s.contentType, value.content)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card muted">File-based document (upload screen not built in this prototype).</div>
      )}

      <div className="card">
        <h3>Actions</h3>
        {actions.length === 0 ? <p className="muted">No workflow actions in this status.</p> : null}
        {actions.map((t) => (
          <form key={t.action} action={revisionAction} className="row" style={{ marginBottom: 10 }}>
            <input type="hidden" name="revisionId" value={rev.revisionId} />
            <input type="hidden" name="action" value={t.action} />
            <strong style={{ minWidth: 90 }}>{t.action}</strong>
            {t.signature ? (
              <label>
                Password (e-signature: “{t.signature.meaning}”)
                <input type="password" name="password" />
              </label>
            ) : null}
            <label>
              Reason{t.reasonRequired ? " (required)" : ""}
              <input name="reason" size={30} />
            </label>
            {t.action === "approve" ? (
              <label>
                Effective date
                <input type="date" name="effectiveDate" defaultValue={today} />
              </label>
            ) : null}
            <button type="submit">{t.action}</button>
            <span className="muted">needs {t.permission}{t.sod ? ` · not the user who did ${t.sod.notSameUserAs.join(" or ")}` : ""}</span>
          </form>
        ))}
        {rev.status === "effective" && data.openRevision === 0 ? (
          <form action={startRevisionAction} className="row" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
            <input type="hidden" name="documentId" value={rev.documentId} />
            <input type="hidden" name="fromRevisionId" value={rev.revisionId} />
            <strong>New revision</strong>
            <label>
              Change type
              <select name="changeType">
                <option value="substantive">substantive</option>
                <option value="periodic_no_change">periodic, no change</option>
              </select>
            </label>
            <label>
              Reason (required)
              <input name="reason" size={30} />
            </label>
            <button type="submit">Start revision</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <h3>E-signatures</h3>
        {data.signatures.length === 0 ? <p className="muted">None yet.</p> : (
          <table><tbody>{data.signatures.map((s, i) => (
            <tr key={i}><td>{s.meaning}</td><td>{s.display_name}</td><td>{s.signed_at.toISOString().replace("T", " ").slice(0, 19)} UTC</td><td>{s.reason ?? ""}</td></tr>
          ))}</tbody></table>
        )}
        <h3>Workflow history</h3>
        {data.steps.length === 0 ? <p className="muted">No steps yet.</p> : (
          <table><tbody>{data.steps.map((s) => (
            <tr key={s.seq}><td>{s.seq}</td><td>{s.action}</td><td>{s.from_state} → {s.to_state}</td><td>{s.display_name}</td><td>{s.reason ?? ""}</td><td>{s.occurred_at.toISOString().replace("T", " ").slice(0, 19)} UTC</td></tr>
          ))}</tbody></table>
        )}
        <h3>Revision history (generated)</h3>
        {data.history.length === 0 ? <p className="muted">No effective revisions yet.</p> : (
          <table><tbody>{data.history.map((h) => (
            <tr key={h.revisionNo}><td>Rev {rev2(h.revisionNo)}</td><td>{h.effectiveDate}</td><td>{h.reason}</td><td className="status">{h.status}</td></tr>
          ))}</tbody></table>
        )}
      </div>
    </>
  );
}
