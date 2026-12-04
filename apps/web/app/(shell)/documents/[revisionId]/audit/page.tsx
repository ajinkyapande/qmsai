import { documentAuditTrail, getRevision } from "@qms/doc";
import Link from "next/link";
import { asUser, currentUser } from "../../../../../lib/server";

export const dynamic = "force-dynamic";

/** DOC-REQ-093: everything that happened to this document, from the hash-chained audit trail. */
export default async function AuditPage({ params }: { params: Promise<{ revisionId: string }> }) {
  const { revisionId } = await params;
  const user = await currentUser();
  let refusal: string | null = null;
  const data = await asUser(user, async (c) => {
    const rev = await getRevision(c, revisionId);
    return { rev, trail: await documentAuditTrail(c, rev.documentId) };
  }).catch((e: unknown) => {
    refusal = e instanceof Error ? e.message : String(e);
    return null;
  });
  if (data === null) {
    return (
      <>
        <p><Link href={`/documents/${revisionId}`}>← Back to the document</Link></p>
        <div className="alert error" role="alert">{refusal}</div>
      </>
    );
  }
  return (
    <>
      <p><Link href={`/documents/${revisionId}`}>← Back to the document</Link></p>
      <div className="page-head">
        <div>
          <h1>Audit trail</h1>
          <p>{data.rev.docNumber} · {data.trail.length} events · oldest first · tamper-evident (hash-chained)</p>
        </div>
        <a className="btn ghost" href={`/documents/${revisionId}/audit/csv`}>⇩ Export CSV</a>
      </div>
      <div className="card">
        <div className="scroll-region"><table className="table">
          <thead><tr><th>When (UTC)</th><th>Who</th><th>What</th><th>Record</th><th>Reason</th></tr></thead>
          <tbody>
            {data.trail.map((e) => (
              <tr key={e.seq}>
                <td data-label="When">{e.at.toISOString().replace("T", " ").slice(0, 19)}</td>
                <td data-label="Who">{e.actorName ?? "system"}</td>
                <td data-label="What"><code>{e.action}</code></td>
                <td data-label="Record">{e.recordType}{e.recordVersion !== null ? ` v${e.recordVersion}` : ""}</td>
                <td data-label="Reason">{e.reason ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}
