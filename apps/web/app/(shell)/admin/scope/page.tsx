import { getQmsScope } from "@qms/doc";
import { hasPermission } from "@qms/kernel";
import { redirect } from "next/navigation";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { setQmsScopeAction } from "../../../actions";

export const dynamic = "force-dynamic";

/** DOC-REQ-072: QMS scope, regulatory roles and clause applicability (ISO 13485 4.1.1, 4.2.2 a). */
export default async function ScopePage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    if (!(await hasPermission(c, user.userId, "doc.admin"))) return null;
    return {
      scope: await getQmsScope(c),
      manuals: (await c.query<{ id: string; label: string }>(`SELECT d.id, d.doc_number || ' ' || d.title AS label FROM doc.document d WHERE d.type_code = 'QM' ORDER BY d.doc_number`)).rows,
    };
  });
  if (data === null) redirect("/?error=" + encodeURIComponent("Only document controllers can change the QMS scope."));
  const s = data.scope;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>QMS scope</h1>
          <p>{s ? `Version ${s.version} · ${s.reason} · signed by ${s.setBy}` : "Not set yet — the content is a decision for the Head of Quality."}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      {s ? (
        <div className="card">
          <p>{s.statement}</p>
          <p className="small">Quality Manual: {s.qualityManualDocNumber ?? "—"} · Roles: {s.roles.map((r) => `${r.jurisdiction}: ${r.role}`).join(" · ") || "—"}</p>
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Clause</th><th>Applicable</th><th>Justification</th></tr></thead>
            <tbody>
              {s.clauses.map((c) => (
                <tr key={c.clause}><td data-label="Clause">{c.clause}</td><td data-label="Applicable">{c.applicable ? "Yes" : "Not applicable"}</td><td data-label="Justification">{c.justification ?? ""}</td></tr>
              ))}
            </tbody>
          </table></div>
        </div>
      ) : null}
      <form action={setQmsScopeAction} className="card form">
        <div className="card-head"><h2>{s ? "New version" : "Set the scope"}</h2><span className="muted small">signed · every version kept</span></div>
        <label className="field">Scope statement<textarea name="statement" rows={3} defaultValue={s?.statement ?? ""} required /></label>
        <label className="field">Regulatory roles — one per line, <code>jurisdiction: role</code>
          <textarea name="roles" rows={3} defaultValue={s?.roles.map((r) => `${r.jurisdiction}: ${r.role}`).join("\n") ?? ""} />
        </label>
        <label className="field">Clauses — one per line, <code>7.3 | applicable</code> or <code>7.5.3 | not applicable | justification</code>
          <textarea name="clauses" rows={5} defaultValue={s?.clauses.map((c) => (c.applicable ? `${c.clause} | applicable` : `${c.clause} | not applicable | ${c.justification ?? ""}`)).join("\n") ?? ""} />
        </label>
        <label className="field">Quality Manual
          <select name="qualityManualDocumentId" defaultValue=""><option value="">—</option>{data.manuals.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
        </label>
        <label className="field">Reason<input name="reason" required /></label>
        <label className="field">Password — e-signature “QMS scope approved”<input type="password" name="password" autoComplete="current-password" /></label>
        <button type="submit">Save scope</button>
      </form>
    </>
  );
}
