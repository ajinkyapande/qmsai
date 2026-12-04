import { DOC_REVISION_WORKFLOW, linkWarnings, listForms, revisionHistory, viewRevision, type RevisionView } from "@qms/doc";
import Link from "next/link";
import { Flash, rev2, StatusBadge } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { hasPermission } from "@qms/kernel";
import { DistributionCard } from "./distribution-card";
import { FormSchemaCard } from "./form-schema-card";
import { TrainingCard } from "./training-card";
import { attachFileAction, importDocxIntoDraftAction, reassignOwnerAction } from "../../../actions";
import { periodicReviewAction, revisionAction, saveSectionAction, startRevisionAction } from "../../../actions";

export const dynamic = "force-dynamic";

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

const STEPS = [
  { key: "draft", label: "Draft", meaning: null },
  { key: "in_review", label: "In review", meaning: "Prepared" },
  { key: "pending_approval", label: "Pending approval", meaning: "Checked — reviewed for adequacy" },
  { key: "approved", label: "Approved", meaning: "Approved for issue" },
  { key: "effective", label: "Effective", meaning: null },
] as const;

function stepIndex(status: string): number {
  const i = STEPS.findIndex((s) => s.key === status);
  return i >= 0 ? i : status === "superseded" || status === "obsolete" ? STEPS.length : -1;
}

const ACTION_HELP: Record<string, string> = {
  submit: "Send the draft for checking. Signs as “Prepared”.",
  return: "Send back to the author for changes.",
  check: "Confirm the content is adequate. Signs as “Checked”.",
  reject: "Send back to draft from approval.",
  approve: "Approve for issue and set the effective date.",
  withdraw: "Withdraw this revision (obsolete if it is effective).",
};

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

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
  // DOC-REQ-050: who may open which revision is decided by the DOC package; refusals are shown, not crashed on.
  let refusal: string | null = null;
  const data = await asUser(user, async (c) => {
    const rev = await viewRevision(c, revisionId);
    return {
      rev,
      owner: (
        await c.query<{ id: string | null; name: string | null }>(
          `SELECT u.id, u.display_name AS name FROM doc.document d LEFT JOIN kernel.app_user u ON u.id = d.owner_user_id WHERE d.id = $1`,
          [rev.documentId],
        )
      ).rows[0],
      isDocAdmin: await hasPermission(c, user.userId, "doc.admin"),
      forms: await listForms(c, rev.documentId),
      previousId: (
        await c.query<{ id: string }>(`SELECT id FROM doc.revision WHERE document_id = $1 AND revision_no < $2 ORDER BY revision_no DESC LIMIT 1`, [rev.documentId, rev.revisionNo])
      ).rows[0]?.id ?? null,
      activeUsers: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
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
           WHERE st.instance_id = $1 ORDER BY st.seq DESC`,
          [rev.workflowInstanceId],
        )
      ).rows,
      canReview: await hasPermission(c, user.userId, "doc.revision.review"),
      mayAuthor: await hasPermission(c, user.userId, "doc.revision.author"),
      pdfSha256: (await c.query<{ pdf_sha256: string | null }>(`SELECT pdf_sha256 FROM doc.revision WHERE id = $1`, [revisionId])).rows[0]?.pdf_sha256 ?? null,
      openRevision: (
        await c.query(`SELECT 1 FROM doc.revision WHERE document_id = $1 AND status IN ('draft','in_review','pending_approval','approved')`, [
          rev.documentId,
        ])
      ).rowCount,
    };
  }).catch((e: unknown) => {
    refusal = e instanceof Error ? e.message : String(e);
    return null;
  });
  if (data === null) {
    return (
      <>
        <p><Link href="/documents">← Documents</Link></p>
        <div className="alert error" role="alert">{refusal}</div>
      </>
    );
  }
  const { rev } = data;
  const state = workflowState(rev);
  const actions = state === null ? [] : DOC_REVISION_WORKFLOW.transitions.filter((t) => t.from.includes(state));
  const today = new Date().toISOString().slice(0, 10);
  const editable = rev.status === "draft" && rev.authoringMode === "structured";
  // DOC-REQ-071: the package checks the author's scope; the page only hides the editor from non-authors.
  const canEditFormFields = data.mayAuthor;
  const current = stepIndex(rev.status);
  const signerFor = (meaning: string | null) =>
    meaning === null ? undefined : [...data.signatures].reverse().find((s) => s.meaning === meaning)?.display_name;
  const filled = rev.templateSections.filter((s) => rev.sections[s.key] !== undefined).length;

  return (
    <>
      <p className="small"><Link href="/documents">← Documents</Link></p>
      <Flash error={error} ok={ok} />

      <div className="card">
        <div className="card-head" style={{ marginBottom: 4 }}>
          <div>
            <div className="docnum">{rev.displayNumber === rev.docNumber ? `${rev.docNumber} · Rev ${rev2(rev.revisionNo)}` : rev.displayNumber}</div>
            <h1 style={{ marginTop: 4 }}>{rev.title}</h1>
          </div>
          <span className="head-actions">
            {rev.authoringMode === "structured" ? (
              <a className="btn ghost" href={`/documents/${rev.revisionId}/pdf`} target="_blank" rel="noopener">⇩ PDF</a>
            ) : null}
            {data.isDocAdmin ? <Link className="btn ghost" href={`/documents/${rev.revisionId}/audit`}>☰ Audit trail</Link> : null}
            {data.previousId ? (
              <Link className="btn ghost" href={`/documents/${rev.revisionId}/compare?with=${data.previousId}`}>⇄ Compare with Rev {rev2(rev.revisionNo - 1)}</Link>
            ) : null}
            <StatusBadge status={rev.status} />
          </span>
        </div>
        <div className="chips">
          <span className="chip">{rev.typeCode}{rev.department ? ` · ${rev.department}` : ""}</span>
          <span className="chip">Change: {rev.changeType.replace(/_/g, " ")}</span>
          <span className="chip">Training: {rev.trainingRequired ? "required" : "not required"}</span>
          {rev.effectiveDate ? <span className="chip">Effective {rev.effectiveDate}</span> : null}
          {rev.revisionDueDate ? <span className="chip">Review due {rev.revisionDueDate}</span> : null}
          {data.pdfSha256 ? <span className="chip" title={`SHA-256 ${data.pdfSha256}`}>Approved PDF stored · SHA-256 {data.pdfSha256.slice(0, 12)}…</span> : null}
        </div>
        {rev.reason ? <p className="muted small" style={{ marginBottom: 0 }}>Reason for revision: “{rev.reason}”</p> : null}
        <p className="muted small" style={{ marginBottom: 0 }}>Owner: {data.owner?.name ?? "—"}</p>
        {["superseded", "obsolete", "withdrawn"].includes(rev.status) ? (
          <div className="alert warn" role="status">This revision is no longer current. Use the effective revision for your work.</div>
        ) : null}
        {rev.status !== "withdrawn" ? (
          <ol className="stepper" aria-label="Approval progress">
            {STEPS.map((s, i) => (
              <li key={s.key} className={`step ${i < current ? "done" : ""} ${i === current ? "current" : ""}`}>
                {s.label}
                <span className="who-signed">{signerFor(s.meaning) ?? " "}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {data.warnings.map((w) => <div key={w} className="alert error" style={{ marginTop: 12 }}>{w}</div>)}
      </div>

      <div className="grid-2" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="card-head">
            <h2>Content</h2>
            {rev.authoringMode === "structured" ? (
              <span className="muted small">{filled}/{rev.templateSections.length} sections filled{editable ? " · editable" : " · read only"}</span>
            ) : null}
          </div>
          {rev.authoringMode !== "structured" ? (
            <p className="muted">File-based document. Upload is not part of this prototype yet.</p>
          ) : (
            rev.templateSections.map((s) => {
              const value = rev.sections[s.key];
              return (
                <div key={s.key} id={`s-${s.key}`} className="section">
                  <div className="section-head">
                    <h3><span className="section-num">{s.number}</span>{s.heading}</h3>
                    {value === undefined && s.required ? <span className="missing">required</span> : null}
                  </div>
                  {editable ? (
                    <form action={saveSectionAction} className="form">
                      <input type="hidden" name="revisionId" value={rev.revisionId} />
                      <input type="hidden" name="sectionKey" value={s.key} />
                      <input type="hidden" name="contentType" value={s.contentType} />
                      <input type="hidden" name="lockVersion" value={rev.lockVersion} />
                      <textarea
                        name="value"
                        aria-label={s.heading}
                        defaultValue={asText(s.contentType, value?.content)}
                        placeholder={s.contentType === "procedure" ? "7.1.1 First step\n7.1.2 Next step" : s.contentType === "list" ? "One item per line" : ""}
                      />
                      <div className="form-row" style={{ gridTemplateColumns: "1fr auto" }}>
                        {s.allowNa ? (
                          <label className="check"><input type="checkbox" name="notApplicable" defaultChecked={value?.notApplicable ?? false} /> Not applicable</label>
                        ) : <span />}
                        <button type="submit" className="ghost">Save</button>
                      </div>
                    </form>
                  ) : value === undefined ? (
                    <p className="section-body na">Not filled</p>
                  ) : value.notApplicable ? (
                    <p className="section-body na">Not applicable</p>
                  ) : (
                    <p className="section-body">{asText(s.contentType, value.content)}</p>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Actions</h2></div>
            {actions.length === 0 && !(rev.status === "effective" && data.openRevision === 0) ? (
              <p className="muted">No actions available in this status.</p>
            ) : null}
            <div className="actions">
              {actions.map((t) => (
                <form key={t.action} action={revisionAction} className="action form">
                  <input type="hidden" name="revisionId" value={rev.revisionId} />
                  <input type="hidden" name="action" value={t.action} />
                  <div className="action-head">
                    <span className="action-name">{t.action}</span>
                    <span className="muted small">{t.permission}</span>
                  </div>
                  <span className="muted small">
                    {ACTION_HELP[t.action]}
                    {t.sod ? ` Not allowed for the user who did ${t.sod.notSameUserAs.join(" or ")}.` : ""}
                  </span>
                  {t.action === "approve" ? (
                    <label className="field">Effective date<input type="date" name="effectiveDate" defaultValue={today} /></label>
                  ) : null}
                  <label className="field">Reason{t.reasonRequired ? " (required)" : " (optional)"}<input name="reason" /></label>
                  {t.signature ? (
                    <label className="field">Password — e-signature “{t.signature.meaning}”
                      <input type="password" name="password" autoComplete="current-password" />
                    </label>
                  ) : null}
                  <button type="submit" className={t.action === "withdraw" || t.action === "reject" ? "danger" : ""}>{t.action}</button>
                </form>
              ))}
              {rev.status === "effective" && data.openRevision === 0 && data.canReview ? (
                <form action={periodicReviewAction} className="action form">
                  <input type="hidden" name="revisionId" value={rev.revisionId} />
                  <div className="action-head">
                    <span className="action-name">Periodic review</span>
                    <span className="muted small">due {rev.revisionDueDate}</span>
                  </div>
                  <span className="muted small">Confirm the document is still adequate, or say what must change.</span>
                  <label className="field">Outcome
                    <select name="outcome">
                      <option value="no_change">No change required</option>
                      <option value="revision_needed">Revision required</option>
                    </select>
                  </label>
                  <label className="field">Comment (required if a revision is needed)<input name="comment" /></label>
                  <label className="field">Password — e-signature “Reviewed”
                    <input type="password" name="password" autoComplete="current-password" />
                  </label>
                  <button type="submit">Record review</button>
                </form>
              ) : null}
              {rev.status === "effective" && data.openRevision === 0 ? (
                <form action={startRevisionAction} className="action form">
                  <input type="hidden" name="documentId" value={rev.documentId} />
                  <input type="hidden" name="fromRevisionId" value={rev.revisionId} />
                  <div className="action-head"><span className="action-name">New revision</span></div>
                  <label className="field">Change type
                    <select name="changeType">
                      <option value="substantive">Substantive change</option>
                      <option value="periodic_no_change">Periodic review, no change</option>
                    </select>
                  </label>
                  <label className="field">Reason (required)<input name="reason" /></label>
                  <button type="submit" className="ghost">Start revision</button>
                </form>
              ) : null}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>E-signatures</h2></div>
            {data.signatures.length === 0 ? <p className="muted">None yet.</p> : (
              <ul className="timeline">
                {data.signatures.map((s, i) => (
                  <li key={i}>
                    <strong>{s.meaning}</strong> · {s.display_name}
                    <div className="when">{fmt(s.signed_at)}{s.reason ? ` · ${s.reason}` : ""}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="card-head"><h2>Activity</h2></div>
            {data.steps.length === 0 ? <p className="muted">No workflow steps yet.</p> : (
              <ul className="timeline">
                {data.steps.map((s) => (
                  <li key={s.seq}>
                    <strong style={{ textTransform: "capitalize" }}>{s.action}</strong> by {s.display_name}
                    <div className="when">{s.from_state.replace("_", " ")} → {s.to_state.replace("_", " ")} · {fmt(s.occurred_at)}{s.reason ? ` · “${s.reason}”` : ""}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="card-head"><h2>Revision history</h2></div>
            {data.history.length === 0 ? <p className="muted">No effective revisions yet.</p> : (
              <div className="scroll-region"><table className="table">
                <tbody>
                  {data.history.map((h) => (
                    <tr key={h.revisionNo}>
                      <td data-label="Revision">Rev {rev2(h.revisionNo)}</td>
                      <td data-label="Effective">{h.effectiveDate}</td>
                      <td data-label="Reason">{h.reason}</td>
                      <td data-label="Status"><StatusBadge status={h.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </div>
        </div>
      </div>
      {data.isDocAdmin ? (
        <form action={reassignOwnerAction} className="card form">
          <div className="card-head"><h2>Owner</h2><span className="muted small">document controller only · audited</span></div>
          <input type="hidden" name="documentId" value={rev.documentId} />
          <input type="hidden" name="revisionId" value={rev.revisionId} />
          <div className="form-row">
            <label className="field">New owner
              <select name="newOwnerUserId" defaultValue={data.owner?.id ?? ""}>
                {data.activeUsers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
            <label className="field">Reason<input name="reason" required placeholder="e.g. previous owner left the company" /></label>
          </div>
          <button type="submit" className="ghost">Reassign owner</button>
        </form>
      ) : null}
      {rev.authoringMode === "structured" && rev.status === "draft" ? (
        <form action={importDocxIntoDraftAction} className="card form" encType="multipart/form-data">
          <div className="card-head"><h2>Import from Word</h2><span className="muted small">fills the sections; check each before submitting</span></div>
          <input type="hidden" name="revisionId" value={rev.revisionId} />
          <label className="field">SOP in Word (.docx)<input type="file" name="docx" accept=".docx" required /></label>
          <button type="submit" className="ghost">Import sections</button>
        </form>
      ) : null}
      {rev.authoringMode === "file" && rev.status === "draft" ? (
        <form action={attachFileAction} className="card form" encType="multipart/form-data">
          <div className="card-head"><h2>Document file</h2><span className="muted small">PDF · the approved copy is exactly this file</span></div>
          <input type="hidden" name="revisionId" value={rev.revisionId} />
          <p className="small">{rev.sourceSha256 ? `Attached · SHA-256 ${rev.sourceSha256.slice(0, 12)}…` : "No file attached yet. A file is needed before submitting."}</p>
          <label className="field">{rev.sourceSha256 ? "Replace with" : "PDF file"}<input type="file" name="file" accept="application/pdf" required /></label>
          <button type="submit">Upload</button>
        </form>
      ) : null}
      {data.forms.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>Forms</h2><span className="muted small">numbered from this document</span></div>
          <ul className="timeline">{data.forms.map((f) => <li key={f.documentId}><span className="docnum">{f.docNumber}</span> {f.title}</li>)}</ul>
        </div>
      ) : null}
      {rev.displayNumber !== rev.docNumber ? <FormSchemaCard rev={rev} canEdit={canEditFormFields} /> : null}
      <DistributionCard user={user} rev={rev} />
      <TrainingCard user={user} revisionId={rev.revisionId} revisionNo={rev.revisionNo} status={rev.status} />
    </>
  );
}
