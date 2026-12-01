// DOC-REQ-093: audit trail export of one document (CSV, UTF-8).
import { documentAuditTrail, getRevision } from "@qms/doc";
import { asUser, currentUser } from "../../../../../../lib/server";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET(_request: Request, { params }: { params: Promise<{ revisionId: string }> }): Promise<Response> {
  const { revisionId } = await params;
  const user = await currentUser();
  try {
    const { rev, trail } = await asUser(user, async (c) => {
      const r = await getRevision(c, revisionId);
      return { rev: r, trail: await documentAuditTrail(c, r.documentId) };
    });
    const lines = [
      ["seq", "occurred_at_utc", "actor", "action", "record_type", "record_id", "record_version", "reason", "details"].join(","),
      ...trail.map((e) => [e.seq, e.at.toISOString(), e.actorName ?? "system", e.action, e.recordType, e.recordId, e.recordVersion ?? "", e.reason ?? "", JSON.stringify(e.after ?? null)].map(cell).join(",")),
    ];
    return new Response(`${lines.join("\r\n")}\r\n`, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${rev.docNumber} audit trail.csv"`, "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return new Response(`Audit trail not available: ${(e as Error).message}`, { status: 403, headers: { "Content-Type": "text/plain" } });
  }
}
