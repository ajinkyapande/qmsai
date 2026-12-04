import { USER_ADMIN_PERMISSION } from "@qms/auth";
import { hasPermission } from "@qms/kernel";
import { redirect } from "next/navigation";
import { Flash } from "../../../../components/ui";
import { CreateUserForm, IssuePasswordForm } from "../../../../components/user-forms";
import { asUser, currentUser, qms } from "../../../../lib/server";
import { inviteUserAction, resendInvitationAction, setUserActiveAction, setUserRolesAction } from "../../../actions";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const allowed = await asUser(user, (c) => hasPermission(c, user.userId, USER_ADMIN_PERMISSION));
  if (!allowed) redirect("/?error=" + encodeURIComponent("Only administrators can manage users."));
  const [users, roles] = await Promise.all([
    qms().users.listUsers(user.userId),
    asUser(user, async (c) => (await c.query<{ key: string; name: string }>(`SELECT key, name FROM kernel.role ORDER BY name`)).rows),
  ]);
  const roleName = Object.fromEntries(roles.map((r) => [r.key, r.name]));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Users</h1>
          <p>Invite employees and give them roles. Every change is recorded in the audit trail.</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      {qms().mailMode === "console" ? (
        <div className="alert warn">E-mail is not connected: invitation links are printed in the server log only.</div>
      ) : null}

      <CreateUserForm roles={roles} />

      <details className="card">
      <summary>Invite by e-mail instead</summary>
      <form action={inviteUserAction} className="form" id="invite">
        <div className="card-head"><h2>Invite a user</h2><span className="muted small">they receive a link to choose their password (valid 72 h)</span></div>
        <div className="form-row">
          <label className="field">Name<input name="name" required placeholder="Neha Sharma" /></label>
          <label className="field">E-mail<input name="email" type="email" required placeholder="neha@company.com" /></label>
        </div>
        <fieldset className="roles">
          <legend>Roles</legend>
          {roles.map((r) => (
            <label key={r.key} className="check"><input type="checkbox" name="roleKeys" value={r.key} /> {r.name}</label>
          ))}
        </fieldset>
        <button type="submit">Send invitation</button>
      </form>
      </details>

      <div className="card">
        <div className="card-head"><h2>All users</h2><span className="muted small">{users.length} users</span></div>
        <ul className="tasks">
          {users.map((u) => (
            <li key={u.userId} className="task user-row">
              <span className="task-main">
                <span className="task-title">{u.displayName} {u.status === "disabled" ? <span className="badge obsolete">Disabled</span> : null} {u.mustChangePassword ? <span className="badge rag-amber">Must choose own password</span> : null}</span>
                <span className="muted small">{u.email}</span>
                <span className="small">{u.roleKeys.map((k) => roleName[k] ?? k).join(" · ") || "no roles"}</span>
              </span>
              <details>
                <summary>Manage</summary>
                <form action={setUserRolesAction} className="form">
                  <input type="hidden" name="userId" value={u.userId} />
                  <fieldset className="roles">
                    <legend>Roles</legend>
                    {roles.map((r) => (
                      <label key={r.key} className="check"><input type="checkbox" name="roleKeys" value={r.key} defaultChecked={u.roleKeys.includes(r.key)} /> {r.name}</label>
                    ))}
                  </fieldset>
                  <label className="field">Reason for the change<input name="reason" required /></label>
                  <button type="submit">Save roles</button>
                </form>
                <IssuePasswordForm userId={u.userId} email={u.email} />
                <div className="form-row">
                  <form action={resendInvitationAction}>
                    <input type="hidden" name="userId" value={u.userId} />
                    <button type="submit" className="ghost">Send invitation again</button>
                  </form>
                  {u.userId === user.userId ? null : (
                    <form action={setUserActiveAction}>
                      <input type="hidden" name="userId" value={u.userId} />
                      <input type="hidden" name="active" value={u.status === "active" ? "false" : "true"} />
                      <button type="submit" className={u.status === "active" ? "danger" : "ghost"}>{u.status === "active" ? "Disable user" : "Enable user"}</button>
                    </form>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
