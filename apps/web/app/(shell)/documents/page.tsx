import { listDocuments } from "@qms/doc";
import Link from "next/link";
import { Flash, rev2, StatusBadge } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { createDocumentAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await currentUser();
  const { documents, types } = await asUser(user, async (c) => ({
    documents: await listDocuments(c),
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
      <div className="card">
        {documents.length === 0 ? (
          <div className="empty"><div className="big">▤</div>No documents yet. Create the first one below.</div>
        ) : (
          <table className="table">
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
          </table>
        )}
      </div>

      <div className="card" id="new">
        <div className="card-head">
          <h2>New document</h2>
          <span className="muted small">Number comes from the tenant&apos;s scheme, e.g. RGI-SOP-SCM-001</span>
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
