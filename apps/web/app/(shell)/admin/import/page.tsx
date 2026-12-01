import { hasPermission } from "@qms/kernel";
import { redirect } from "next/navigation";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { legacyImportAction } from "../../../actions";

export const dynamic = "force-dynamic";

/** DOC-REQ-096, 097: bring existing (legacy) SOPs in with their history, after data quality checks. */
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    if (!(await hasPermission(c, user.userId, "doc.admin"))) return null;
    return { types: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM doc.document_type WHERE authoring_mode = 'structured' ORDER BY code`)).rows };
  });
  if (data === null) redirect("/?error=" + encodeURIComponent("Only document controllers can import documents."));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Import existing documents</h1>
          <p>Bring a legacy SOP in with its revision history. First check it, then import it with a signed migration record.</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <form action={legacyImportAction} className="card form" encType="multipart/form-data">
        <div className="form-row">
          <label className="field">Word file (.docx)<input type="file" name="docx" accept=".docx" required /></label>
          <label className="field">Signed legacy copy (PDF, optional)<input type="file" name="scan" accept="application/pdf" /></label>
        </div>
        <div className="form-row">
          <label className="field">Document type
            <select name="typeCode">{data.types.map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}</select>
          </label>
          <label className="field">Document number (if not in the header)<input name="docNumber" /></label>
          <label className="field">Department (if not in the number)<input name="department" /></label>
        </div>
        <label className="field">Title (if not in the header)<input name="title" /></label>
        <p className="small muted">Files must be chosen again for each step.</p>
        <button type="submit" name="intent" value="check" className="ghost">1. Check the file</button>
        <label className="field">Accepted issues — one per line, <code>code: reason</code>
          <textarea name="accepted" rows={4} placeholder="no_signed_copy: signed paper original in QA archive (Q-047)" />
        </label>
        <label className="field">How legacy approval is evidenced (reason)<input name="reason" placeholder="e.g. signed paper original in QA archive box 3" /></label>
        <label className="field">Password — e-signature “Migrated — legacy approval evidence verified”<input type="password" name="password" autoComplete="current-password" /></label>
        <button type="submit" name="intent" value="import">2. Import as effective</button>
      </form>
    </>
  );
}
