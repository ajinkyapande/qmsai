// The PDF a user opens or prints (DOC-REQ-054, 060..062): stored approved copy (hash-checked) or a draft render,
// stamped "Uncontrolled when printed" with time and user; watermarked when no longer current.
import { getRevision, revisionPdfForDownload, storeApprovedPdf } from "@qms/doc";
import { asUser, currentUser, qms } from "../../../../../lib/server";

export const dynamic = "force-dynamic";

const APPROVED = ["approved", "effective", "superseded", "obsolete"];

export async function GET(_request: Request, { params }: { params: Promise<{ revisionId: string }> }): Promise<Response> {
  const { revisionId } = await params;
  const user = await currentUser();
  const { appPool, tenantId, files } = qms();
  try {
    const status = (await asUser(user, (c) => getRevision(c, revisionId))).status;
    // Normally stored right after approval; if that job has not run yet, store it now (idempotent).
    if (APPROVED.includes(status)) await storeApprovedPdf(appPool, tenantId, files, revisionId);
    const pdf = await asUser(user, (c) => revisionPdfForDownload(c, files, revisionId, { userName: user.displayName, at: new Date() }));
    return new Response(Buffer.from(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${pdf.fileName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return new Response(`PDF not available: ${(e as Error).message}`, { status: 409, headers: { "Content-Type": "text/plain" } });
  }
}
