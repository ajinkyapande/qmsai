import { listRetention, retentionClasses } from "@qms/doc";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Flash, rev2, StatusBadge } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { disposeRevisionAction, setRetentionClassAction } from "../../../actions";

export const dynamic = "force-dynamic";

/** DOC-REQ-080, 081: retention rules per document type, keep-until dates and signed disposition. */
export default async function RetentionPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    if (!(await hasPermission(c, user.userId, "doc.admin"))) return null;
    return {
      classes: await retentionClasses(c),
      revisions: await listRetention(c),
      types: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM doc.document_type ORDER BY code`)).rows,
    };
  });
  if (data === null) redirect("/?error=" + encodeURIComponent("Only document controllers can manage retention."));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Retention</h1>
          <p>How long old revisions are kept (ISO 13485 §4.2.4, §4.2.5). Revisions are never deleted; disposal is a signed record.</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Rules per document type</h2><span className="muted small">no rule = kept indefinitely</span></div>
        {data.classes.length === 0 ? (
          <p className="muted">No rules yet. The retention periods are a decision for the Head of Quality.</p>
        ) : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Type</th><th>Keep</th><th>Version</th><th>Reason</th><th>Set by</th></tr></thead>
            <tbody>
              {data.classes.map((r) => (
                <tr key={r.typeCode}>
                  <td data-label="Type">{r.typeCode}</td>
                  <td data-label="Keep">{r.periodYears} years after {r.anchor === "effective" ? "the effective date" : "it stops being current"}</td>
                  <td data-label="Version">{r.version}</td>
                  <td data-label="Reason">{r.reason}</td>
                  <td data-label="Set by">{r.setBy}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        <form action={setRetentionClassAction} className="form">
          <div className="form-row">
            <label className="field">Document type
              <select name="typeCode">{data.types.map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}</select>
            </label>
            <label className="field">Keep (years)<input type="number" name="periodYears" min={1} required /></label>
            <label className="field">Counted from
              <select name="anchor"><option value="superseded">when it stops being current</option><option value="effective">the effective date</option></select>
            </label>
          </div>
          <label className="field">Reason (e.g. Quality Manual clause, device lifetime)<input name="reason" required /></label>
          <label className="field">Password — e-signature “Retention rule approved”<input type="password" name="password" autoComplete="current-password" /></label>
          <button type="submit">Save rule</button>
        </form>
      </div>
      <div className="card">
        <div className="card-head"><h2>Old revisions</h2><span className="muted small">{data.revisions.length} kept</span></div>
        {data.revisions.length === 0 ? (
          <p className="muted">No superseded, obsolete or withdrawn revisions.</p>
        ) : (
          <ul className="tasks">
            {data.revisions.map((r) => (
              <li key={r.revisionId} className="task user-row">
                <span className="task-main">
                  <span className="docnum"><Link href={`/documents/${r.revisionId}`}>{r.docNumber} · Rev {rev2(r.revisionNo)}</Link></span>
                  <span className="task-title">{r.title}</span>
                  <span className="muted small"><StatusBadge status={r.status} /> ended {r.endedOn} · keep until {r.retainUntil ?? "indefinitely (no rule)"}</span>
                </span>
                {r.dueForDisposition ? (
                  <form action={disposeRevisionAction} className="form-row">
                    <input type="hidden" name="revisionId" value={r.revisionId} />
                    <label className="field">Reason<input name="reason" required defaultValue="Retention period ended" /></label>
                    <label className="field">Password — “Disposed”<input type="password" name="password" /></label>
                    <button type="submit" className="danger">Dispose</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
