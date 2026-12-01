import { compareRevisions } from "@qms/doc";
import Link from "next/link";
import { rev2 } from "../../../../../components/ui";
import { asUser, currentUser } from "../../../../../lib/server";

export const dynamic = "force-dynamic";

/** DOC-REQ-025: what changed between two revisions of a document, section by section. */
export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ revisionId: string }>;
  searchParams: Promise<{ with?: string }>;
}) {
  const { revisionId } = await params;
  const { with: other } = await searchParams;
  const user = await currentUser();
  let message: string | null = null;
  const result = other
    ? await asUser(user, (c) => compareRevisions(c, other, revisionId)).catch((e: unknown) => {
        message = e instanceof Error ? e.message : String(e);
        return null;
      })
    : null;
  if (result === null) {
    return (
      <>
        <p><Link href={`/documents/${revisionId}`}>← Back to the document</Link></p>
        <div className="alert error" role="alert">{message ?? "Choose a revision to compare with."}</div>
      </>
    );
  }
  const changed = result.sections.filter((s) => s.change !== "unchanged");
  return (
    <>
      <p><Link href={`/documents/${revisionId}`}>← Back to the document</Link></p>
      <div className="page-head">
        <div>
          <h1>Compare revisions</h1>
          <p>
            {result.to.docNumber} · Rev {rev2(result.from.revisionNo)} → Rev {rev2(result.to.revisionNo)} · {changed.length} section
            {changed.length === 1 ? "" : "s"} changed
          </p>
        </div>
      </div>
      {result.to.reason ? <div className="alert">Reason for change: “{result.to.reason}”</div> : null}
      {result.sections.map((s) => (
        <div key={s.key} className={`card compare ${s.change}`}>
          <div className="card-head">
            <h2>{s.number} {s.heading}</h2>
            <span className={`chip ${s.change}`}>{s.change === "unchanged" ? "No change" : s.change === "added" ? "Added" : "Changed"}</span>
          </div>
          {s.change === "unchanged" ? (
            <p className="muted small" style={{ whiteSpace: "pre-wrap" }}>{s.after || "—"}</p>
          ) : (
            <pre className="diff">
              {s.diff.map((d, i) => (
                <span key={i} className={`diff-${d.op}`}>{d.op === "add" ? "+ " : d.op === "del" ? "− " : "  "}{d.text}{"\n"}</span>
              ))}
            </pre>
          )}
        </div>
      ))}
    </>
  );
}
