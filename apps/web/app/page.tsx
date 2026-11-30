import { listDocuments } from "@qms/doc";
import { asUser, currentUser } from "../lib/server";
import { createDocumentAction, signOut } from "./actions";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await currentUser();
  const [documents, types] = await asUser(user, async (c) => [
    await listDocuments(c),
    (await c.query<{ code: string; name: string; uses_department: boolean }>(`SELECT code, name, uses_department FROM doc.document_type ORDER BY code DESC`)).rows,
  ] as const);
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <div>
          Signed in as <strong>{user.displayName}</strong> <span className="muted">({user.email})</span>
        </div>
        <form action={signOut}>
          <button className="secondary" type="submit">Sign out</button>
        </form>
      </div>
      {error ? <div className="error">{error}</div> : null}
      <div className="card">
        <h3>Master document list</h3>
        {documents.length === 0 ? (
          <p className="muted">No documents yet. Create one below (as the author).</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Number</th><th>Title</th><th>Effective revision</th><th>Revision due</th><th>Open revision</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.documentId}>
                  <td>{d.docNumber}{d.status === "withdrawn" ? <span className="muted"> (withdrawn)</span> : null}</td>
                  <td>{d.title}</td>
                  <td>
                    {d.effective ? (
                      <a href={`/documents/${d.effective.revisionId}`}>Rev {String(d.effective.revisionNo).padStart(2, "0")} · {d.effective.effectiveDate}</a>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>{d.effective?.revisionDueDate ?? <span className="muted">—</span>}</td>
                  <td>
                    {d.open ? (
                      <a href={`/documents/${d.open.revisionId}`}>
                        Rev {String(d.open.revisionNo).padStart(2, "0")} · <span className="status">{d.open.status.replace("_", " ")}</span>
                      </a>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="card">
        <h3>New document</h3>
        <form action={createDocumentAction} className="row">
          <label>
            Type
            <select name="typeCode">
              {types.map((t) => (
                <option key={t.code} value={t.code}>{t.code} — {t.name}</option>
              ))}
            </select>
          </label>
          <label>
            Title
            <input name="title" required placeholder="Vendor Evaluation, Monitoring and Improvement" size={40} />
          </label>
          <label>
            Department (SOPs)
            <input name="department" placeholder="SCM" size={8} />
          </label>
          <button type="submit">Create</button>
        </form>
        <p className="muted">Needs the author role. The number comes from the tenant&apos;s numbering scheme (e.g. RGI-SOP-SCM-001).</p>
      </div>
    </>
  );
}
