import { hasPermission } from "@qms/kernel";
import { redirect } from "next/navigation";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { setRoleScopeAction } from "../../../actions";

export const dynamic = "force-dynamic";

/** DOC-REQ-092: which document types and departments each role's document permissions cover. */
export default async function DocumentAccessPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    if (!(await hasPermission(c, user.userId, "doc.admin"))) return null;
    const roles = await c.query<{ key: string; name: string; permissions: string[]; scopes: string[] }>(
      `SELECT r.key, r.name,
              array(SELECT rp.permission FROM kernel.role_permission rp WHERE rp.role_key = r.key AND rp.permission LIKE 'doc.%' ORDER BY 1) AS permissions,
              array(SELECT s.type_code || '/' || s.department FROM doc.role_scope s WHERE s.role_key = r.key ORDER BY 1) AS scopes
         FROM kernel.role r ORDER BY r.name`,
    );
    return roles.rows.filter((r) => r.permissions.length > 0);
  });
  if (data === null) redirect("/?error=" + encodeURIComponent("Only document controllers can change document access."));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Document access</h1>
          <p>Limit a role&apos;s document permissions to document types and departments. Empty = all documents.</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Roles with document permissions</h2><span className="muted small">e.g. SOP/QA, */SCM — audited</span></div>
        <ul className="tasks">
          {data.map((r) => (
            <li key={r.key} className="task user-row">
              <span className="task-main">
                <span className="task-title">{r.name}</span>
                <span className="muted small">{r.permissions.join(" · ")}</span>
                <span className="small">{r.scopes.length === 0 ? "All document types and departments" : `Only: ${r.scopes.join(", ")}`}</span>
              </span>
              <form action={setRoleScopeAction} className="form-row">
                <input type="hidden" name="roleKey" value={r.key} />
                <label className="field">Scope<input name="scopes" defaultValue={r.scopes.join(", ")} placeholder="all documents" /></label>
                <button type="submit" className="ghost">Save</button>
              </form>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
