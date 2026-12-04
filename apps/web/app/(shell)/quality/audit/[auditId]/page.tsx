import { getAudit, qualityHistory } from "@qms/qev";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../../components/ui";
import { asUser, currentUser } from "../../../../../lib/server";
import { answerItemAction, auditStepAction, checklistItemAction, findingAction } from "../../../../quality-actions";
import { AUDIT_STATUS, CAPA_STATUS, GRADE, statusBadge } from "../../labels";

export const dynamic = "force-dynamic";

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** QEV-REQ-011..014: one audit with checklist, findings, report and closure. */
export default async function AuditPage({ params, searchParams }: { params: Promise<{ auditId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { auditId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    a: await getAudit(c, auditId),
    history: await qualityHistory(c, auditId),
    mayManage: await hasPermission(c, user.userId, "qev.audit.manage"),
  }));
  const { a } = d;
  const isAuditor = a.auditorUserId === user.userId;
  const working = isAuditor && (a.status === "planned" || a.status === "in_progress");
  const hidden = (action: string) => (<><input type="hidden" name="auditId" value={a.auditId} /><input type="hidden" name="action" value={action} /></>);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href={`/quality/audits?year=${a.plannedDate.slice(0, 4)}`}>← Internal audits</Link></p>
          <h1><span className="docnum">{a.number}</span> {a.title}</h1>
          <p><span className={`badge ${statusBadge(a.status)}`}>{AUDIT_STATUS[a.status]}</span> · {a.kind === "for_cause" ? "for cause" : "planned"} · {a.plannedDate} · auditor {a.auditorName} · {a.auditeeDepartment}: {a.auditees.map((x) => x.name).join(", ")}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Scope</dt><dd>{a.scope}</dd>
          <dt>ISO clauses</dt><dd>{a.clauses.join(", ") || "—"}</dd>
          {a.reportSummary ? (<><dt>Report summary</dt><dd>{a.reportSummary}</dd></>) : null}
        </dl>
        {a.status === "planned" && isAuditor ? (
          <form action={auditStepAction} className="form">
            {hidden("start")}
            <p className="small">By starting, you declare that you are independent of the area audited and do not audit your own work.</p>
            <Pw meaning="Auditor independence declared" />
            <button type="submit">Start audit</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Checklist</h2><span className="muted small">{a.items.filter((i) => i.result !== null).length} of {a.items.length} answered</span></div>
        {a.items.length === 0 ? <p className="muted">No questions yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Question</th><th>Result</th><th>Evidence</th></tr></thead>
            <tbody>
              {a.items.map((i) => (
                <tr key={i.itemId}>
                  <td data-label="Question">{i.question}{i.reference ? <div className="muted small">{i.reference}</div> : null}</td>
                  <td data-label="Result">{i.result ? GRADE[i.result] : "—"}</td>
                  <td data-label="Evidence">
                    {i.evidence ?? ""}
                    {isAuditor && a.status === "in_progress" ? (
                      <form action={answerItemAction} className="form">
                        <input type="hidden" name="auditId" value={a.auditId} />
                        <input type="hidden" name="itemId" value={i.itemId} />
                        <select name="result" defaultValue={i.result ?? "conforms"} aria-label="Result">{Object.entries(GRADE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                        <input name="evidence" placeholder="Evidence seen" aria-label={`Evidence for ${i.question}`} required defaultValue={i.evidence ?? ""} />
                        <button type="submit" className="ghost">Save</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {working ? (
          <details>
            <summary className="small">Add a question</summary>
            <form action={checklistItemAction} className="form">
              <input type="hidden" name="auditId" value={a.auditId} />
              <label className="field">Question<input name="question" required /></label>
              <label className="field">Reference (clause or document number)<input name="reference" /></label>
              <button type="submit">Add question</button>
            </form>
          </details>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Findings</h2></div>
        {a.findings.length === 0 ? <p className="muted">No findings.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Grade</th><th>Finding</th><th>CAPA</th></tr></thead>
            <tbody>
              {a.findings.map((f) => (
                <tr key={f.findingId}>
                  <td data-label="Grade"><span className={`badge ${f.grade === "major_nc" ? "rag-red" : f.grade === "minor_nc" ? "rag-amber" : "draft"}`}>{GRADE[f.grade]}</span></td>
                  <td data-label="Finding">{f.description}{f.reference ? <div className="muted small">{f.reference}</div> : null}</td>
                  <td data-label="CAPA">{f.capaId ? <Link href={`/quality/capa/${f.capaId}`}>{f.capaNumber}</Link> : "—"}{f.capaStatus ? ` (${CAPA_STATUS[f.capaStatus]})` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {isAuditor && a.status === "in_progress" ? (
          <details>
            <summary className="small">Record a finding</summary>
            <form action={findingAction} className="form">
              <input type="hidden" name="auditId" value={a.auditId} />
              <label className="field">Grade<select name="grade" defaultValue="minor_nc"><option value="observation">Observation</option><option value="minor_nc">Minor NC</option><option value="major_nc">Major NC</option></select></label>
              <label className="field">Finding<textarea name="description" rows={2} required /></label>
              <label className="field">Reference<input name="reference" /></label>
              <button type="submit">Record finding</button>
            </form>
          </details>
        ) : null}
      </div>

      {a.status === "in_progress" && isAuditor ? (
        <form action={auditStepAction} className="card form">
          {hidden("report")}
          <div className="card-head"><h2>Issue the report</h2><span className="muted small">every minor or major NC raises a CAPA</span></div>
          <label className="field">Summary<textarea name="summary" rows={3} required /></label>
          <Pw meaning="Audit report issued" />
          <button type="submit">Issue report</button>
        </form>
      ) : null}

      {a.status === "reported" && d.mayManage ? (
        <form action={auditStepAction} className="card form">
          {hidden("close")}
          <div className="card-head"><h2>Close the audit</h2><span className="muted small">after every CAPA from it is closed</span></div>
          <Pw meaning="Audit closed" />
          <button type="submit">Close audit</button>
        </form>
      ) : null}

      {a.status === "planned" && d.mayManage ? (
        <details className="card">
          <summary className="small">Cancel this audit</summary>
          <form action={auditStepAction} className="form">
            {hidden("cancel")}
            <label className="field">Reason<input name="reason" required /></label>
            <button type="submit" className="ghost">Cancel audit</button>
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
