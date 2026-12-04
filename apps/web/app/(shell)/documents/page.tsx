import { listDocuments, searchDocuments } from "@qms/doc";
import Link from "next/link";
import { Flash, rev2, StatusBadge } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { createDocumentAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ error?: string; q?: string }> }) {
  const { error, q } = await searchParams;
  const user = await currentUser();
  const { documents, types, hits } = await asUser(user, async (c) => ({
    documents: await listDocuments(c),
    hits: q ? await searchDocuments(c, q) : null,
    types: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM doc.document_type ORDER BY code DESC`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Documents</h1>
          <p>Master document list · {documents.length} document{documents.length === 1 ? "" : "s"}</p>
        </div>
      </div>
      <Flash error={error} />
      <p className="small"><Link href="/documents/external">External documents register →</Link></p>
      <form className="card form-row search" role="search" action="/documents">
        <label className="field">Search effective documents
          <input name="q" type="search" defaultValue={q ?? ""} placeholder="e.g. cleanroom gowning, &quot;rodent bait&quot;, RGI-SOP-QA-001" />
        </label>
        <button type="submit">Search</button>
      </form>
      {hits !== null ? (
        <div className="card">
          <div className="card-head"><h2>Search results</h2><span className="muted small">{hits.length} found · effective revisions only</span></div>
          {hits.length === 0 ? (
            <p className="muted">Nothing found for “{q}”.</p>
          ) : (
            <ul className="tasks">
              {hits.map((h) => (
                <li key={h.revisionId}>
                  <Link href={`/documents/${h.revisionId}`} className="task" style={{ textDecoration: "none" }}>
                    <span className="task-main">
                      <span className="docnum">{h.docNumber} · Rev {rev2(h.revisionNo)}</span>
                      <span className="task-title">{h.title}</span>
                      <span className="muted small">
                        {h.snippet.split(/(\[[^\]]*\])/).map((part, i) =>
                          part.startsWith("[") && part.endsWith("]") ? <mark key={i}>{part.slice(1, -1)}</mark> : <span key={i}>{part}</span>,
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      <div className="card">
        {documents.length === 0 ? (
          <div className="empty"><div className="big">▤</div>No documents yet. Create the first one below.</div>
        ) : (
          <div className="scroll-region"><table className="table">
            <thead>
              <tr><th>Number</th><th>Title</th><th>Effective</th><th>Review due</th><th>In progress</th></tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.documentId}>
                  <td data-label="Number"><span className="docnum">{d.docNumber}</span>{d.status === "withdrawn" ? <> <StatusBadge status="withdrawn" /></> : null}</td>
                  <td data-label="Title">{d.title}</td>
                  <td data-label="Effective">
                    {d.effective ? <Link href={`/documents/${d.effective.revisionId}`}>Rev {rev2(d.effective.revisionNo)} · {d.effective.effectiveDate}</Link> : <span className="muted">—</span>}
                  </td>
                  <td data-label="Review due">{d.effective?.revisionDueDate ?? <span className="muted">—</span>}</td>
                  <td data-label="In progress">
                    {d.open ? (
                      <Link href={`/documents/${d.open.revisionId}`}>Rev {rev2(d.open.revisionNo)} <StatusBadge status={d.open.status} /></Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      <div className="card" id="new">
        <div className="card-head">
          <h2>New document</h2>
          <span className="muted small">Number comes from the tenant&apos;s scheme, e.g. RGI-SOP-SCM-001; forms take their parent&apos;s number + Fnn</span>
        </div>
        <form action={createDocumentAction} className="form">
          <div className="form-row">
            <label className="field">Type
              <select name="typeCode">
                {types.map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
              </select>
            </label>
            <label className="field">Department (SOPs)
              <input name="department" placeholder="SCM" />
            </label>
            <label className="field">Parent document (forms only)
              <select name="parentDocumentId" defaultValue="">
                <option value="">—</option>
                {documents.map((d) => <option key={d.documentId} value={d.documentId}>{d.docNumber} {d.title}</option>)}
              </select>
            </label>
          </div>
          <label className="field">Title
            <input name="title" required placeholder="Vendor Evaluation, Monitoring and Improvement" />
          </label>
          <div><button type="submit">Create draft</button></div>
        </form>
      </div>
    </>
  );
}
