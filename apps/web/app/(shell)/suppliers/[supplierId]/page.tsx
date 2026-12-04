import { getSupplier, listAgreements, listEvaluations, supplierHistory, SUP_APPROVAL_WORKFLOW } from "@qms/sup";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { agreementAction, approvalAction, draftAgreementAction, evaluateSupplierAction, requestApprovalAction, updateSupplierAction } from "../../../supplier-actions";
import { APPROVAL_BADGE, APPROVAL_LABEL } from "../labels";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = { approve: "Approve", condition: "Make conditional", suspend: "Suspend", release: "Release", disqualify: "Disqualify", discontinue: "Discontinue" };

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** SUP-REQ-002..008: one supplier with approvals per scope, agreements, evaluations and history. */
export default async function SupplierPage({ params, searchParams }: { params: Promise<{ supplierId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { supplierId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    s: await getSupplier(c, supplierId),
    agreements: await listAgreements(c, supplierId),
    evaluations: await listEvaluations(c, supplierId),
    history: await supplierHistory(c, supplierId),
    mayManage: await hasPermission(c, user.userId, "sup.supplier.manage"),
    mayApprove: await hasPermission(c, user.userId, "sup.supplier.approve"),
    mayEvaluate: await hasPermission(c, user.userId, "sup.evaluate"),
    classes: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM sup.supplier_class ORDER BY code`)).rows,
    scopes: (await c.query<{ key: string; name: string; outsourced: boolean }>(`SELECT key, name, outsourced FROM sup.scope ORDER BY name`)).rows,
    criteria: (await c.query<{ key: string; name: string; weight: string }>(`SELECT key, name, weight FROM sup.criterion ORDER BY weight DESC, name`)).rows,
    thresholds: (await c.query(`SELECT 1 FROM sup.evaluation_settings WHERE acceptable_min IS NOT NULL`)).rowCount === 1,
  }));
  const { s } = d;
  const open = d.scopes.filter((sc) => !s.approvals.some((a) => a.scopeKey === sc.key));
  const meaning = Object.fromEntries(SUP_APPROVAL_WORKFLOW.transitions.map((t) => [t.action, t]));
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/suppliers">← Suppliers</Link></p>
          <h1>{s.name}</h1>
          <p>{s.erpCode ? `SAP ${s.erpCode}` : "no SAP code"} · {s.classCode ? `class ${s.classCode} (${s.className}): ${s.classRationale}` : "no class yet"}{s.contact ? ` · ${s.contact}` : ""}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />

      <div className="card">
        <div className="card-head"><h2>Approval per scope</h2></div>
        {s.approvals.length === 0 ? <p className="muted">No approval requested yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Scope</th><th>Status</th><th>Since</th><th>Actions</th></tr></thead>
            <tbody>
              {s.approvals.map((a) => {
                const actions = SUP_APPROVAL_WORKFLOW.transitions.filter((t) => t.from.includes(a.status));
                return (
                  <tr key={a.approvalId}>
                    <td data-label="Scope">{a.scopeName}{a.outsourced ? <div className="muted small">outsourced process</div> : null}</td>
                    <td data-label="Status"><span className={`badge ${APPROVAL_BADGE[a.status]}`}>{APPROVAL_LABEL[a.status]}</span></td>
                    <td data-label="Since">{a.approvedAt ? a.approvedAt.toISOString().slice(0, 10) : "—"}</td>
                    <td data-label="Actions">
                      {d.mayApprove && actions.length > 0 ? (
                        <details>
                          <summary className="small">Change status</summary>
                          {actions.map((t) => (
                            <form key={t.action} action={approvalAction} className="form">
                              <input type="hidden" name="supplierId" value={s.supplierId} />
                              <input type="hidden" name="approvalId" value={a.approvalId} />
                              <input type="hidden" name="action" value={t.action} />
                              {t.reasonRequired ? <label className="field">Reason<input name="reason" required /></label> : null}
                              <Pw meaning={meaning[t.action]?.signature?.meaning ?? t.action} />
                              <button type="submit" className={t.action === "approve" || t.action === "release" ? "" : "ghost"}>{ACTION_LABEL[t.action]}</button>
                            </form>
                          ))}
                        </details>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
        {d.mayManage && open.length > 0 ? (
          <form action={requestApprovalAction} className="form">
            <input type="hidden" name="supplierId" value={s.supplierId} />
            <div className="form-row" style={{ gridTemplateColumns: "1fr auto" }}>
              <label className="field">Request approval for
                <select name="scopeKey">{open.map((sc) => <option key={sc.key} value={sc.key}>{sc.name}{sc.outsourced ? " (outsourced)" : ""}</option>)}</select>
              </label>
              <button type="submit">Request approval</button>
            </div>
          </form>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Quality agreements</h2></div>
        {d.agreements.length === 0 ? <p className="muted">No agreements.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Agreement</th><th>Scopes</th><th>Status</th><th>Review due</th><th></th></tr></thead>
            <tbody>
              {d.agreements.map((g) => (
                <tr key={g.agreementId}>
                  <td data-label="Agreement">{g.title}<div className="muted small">{g.reference}</div></td>
                  <td data-label="Scopes">{g.scopeKeys.map((k) => d.scopes.find((sc) => sc.key === k)?.name ?? k).join(", ")}</td>
                  <td data-label="Status">{g.status}{g.effectiveDate ? ` since ${g.effectiveDate}` : ""}{g.terminatedReason ? <div className="muted small">{g.terminatedReason}</div> : null}</td>
                  <td data-label="Review due">{g.reviewDue ?? "—"}</td>
                  <td data-label="">
                    {d.mayApprove && g.status !== "terminated" ? (
                      <details>
                        <summary className="small">{g.status === "draft" ? "Make effective" : "Review / terminate"}</summary>
                        {g.status === "draft" ? (
                          <form action={agreementAction} className="form">
                            <input type="hidden" name="supplierId" value={s.supplierId} />
                            <input type="hidden" name="agreementId" value={g.agreementId} />
                            <input type="hidden" name="mode" value="effective" />
                            <label className="field">Effective from<input type="date" name="effectiveDate" required /></label>
                            <Pw meaning="Quality agreement effective" />
                            <button type="submit">Make effective</button>
                          </form>
                        ) : (
                          <>
                            <form action={agreementAction} className="form">
                              <input type="hidden" name="supplierId" value={s.supplierId} />
                              <input type="hidden" name="agreementId" value={g.agreementId} />
                              <input type="hidden" name="mode" value="review" />
                              <label className="field">Review outcome<input name="note" required /></label>
                              <Pw meaning="Quality agreement reviewed" />
                              <button type="submit">Record review</button>
                            </form>
                            <form action={agreementAction} className="form">
                              <input type="hidden" name="supplierId" value={s.supplierId} />
                              <input type="hidden" name="agreementId" value={g.agreementId} />
                              <input type="hidden" name="mode" value="terminate" />
                              <label className="field">Reason to terminate<input name="note" required /></label>
                              <Pw meaning="Quality agreement terminated" />
                              <button type="submit" className="ghost">Terminate</button>
                            </form>
                          </>
                        )}
                      </details>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {d.mayManage ? (
          <details>
            <summary className="small">Draft an agreement</summary>
            <form action={draftAgreementAction} className="form">
              <input type="hidden" name="supplierId" value={s.supplierId} />
              <div className="form-row">
                <label className="field">Title<input name="title" required /></label>
                <label className="field">Reference (signed document no.)<input name="reference" required /></label>
              </div>
              <fieldset className="field"><legend>Covers</legend>
                <div className="chips">{d.scopes.map((sc) => <label key={sc.key} className="chip"><input type="checkbox" name="scopeKeys" value={sc.key} /> {sc.name}</label>)}</div>
              </fieldset>
              <button type="submit">Draft agreement</button>
            </form>
          </details>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Evaluations</h2></div>
        {d.evaluations.length === 0 ? <p className="muted">Not evaluated yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Period</th><th>Score</th><th>Outcome</th><th>By</th><th>Comments</th></tr></thead>
            <tbody>
              {d.evaluations.map((e) => (
                <tr key={e.evaluationId}>
                  <td data-label="Period">{e.period}</td>
                  <td data-label="Score">{e.total}%</td>
                  <td data-label="Outcome"><span className={`badge ${e.outcome === "acceptable" ? "rag-green" : e.outcome === "conditional" ? "rag-amber" : "rag-red"}`}>{e.outcome}</span></td>
                  <td data-label="By">{e.evaluatedByName}<div className="muted small">{e.evaluatedAt.toISOString().slice(0, 10)}</div></td>
                  <td data-label="Comments">{e.comments ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {d.mayEvaluate && d.criteria.length > 0 ? (
          <details>
            <summary className="small">Record an evaluation</summary>
            <form action={evaluateSupplierAction} className="form">
              <input type="hidden" name="supplierId" value={s.supplierId} />
              <label className="field">Period (e.g. FY 2026-27)<input name="period" required /></label>
              <div className="form-row">
                {d.criteria.map((k) => <label key={k.key} className="field">{k.name} (weight {Number(k.weight)}) — score 0–100<input type="number" min="0" max="100" step="any" name={`score_${k.key}`} required /></label>)}
              </div>
              {d.thresholds ? <p className="muted small">The outcome follows from the configured thresholds.</p> : (
                <label className="field">Outcome (no thresholds configured)
                  <select name="outcome" defaultValue="acceptable"><option value="acceptable">Acceptable</option><option value="conditional">Conditional</option><option value="unacceptable">Unacceptable</option></select>
                </label>
              )}
              <label className="field">Comments<input name="comments" /></label>
              <Pw meaning="Supplier evaluated" />
              <button type="submit">Sign evaluation</button>
            </form>
          </details>
        ) : null}
      </div>

      {d.mayManage ? (
        <details className="card">
          <summary><strong>Edit supplier details and class</strong></summary>
          <form action={updateSupplierAction} className="form">
            <input type="hidden" name="supplierId" value={s.supplierId} />
            <div className="form-row">
              <label className="field">Name<input name="name" required defaultValue={s.name} /></label>
              <label className="field">SAP code<input name="erpCode" defaultValue={s.erpCode ?? ""} /></label>
              <label className="field">Contact<input name="contact" defaultValue={s.contact} /></label>
            </div>
            <div className="form-row">
              <label className="field">Class
                <select name="classCode" defaultValue={s.classCode ?? ""}><option value="">—</option>{d.classes.map((k) => <option key={k.code} value={k.code}>{k.code} · {k.name}</option>)}</select>
              </label>
              <label className="field">Why this class<input name="classRationale" defaultValue={s.classRationale ?? ""} /></label>
            </div>
            <button type="submit">Save</button>
          </form>
        </details>
      ) : null}

      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">
          {d.history.map((h, i) => (
            <li key={i}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}{h.reason ? ` · ${h.reason}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>
          ))}
        </ul>
      </details>
    </>
  );
}
