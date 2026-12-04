import { MIN_PASSWORD_LENGTH } from "@qms/auth";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { changePasswordAction, renameAction } from "../../profile-actions";

export const dynamic = "force-dynamic";

/** The signed-in user's profile: name, e-mail, roles and permissions, password (KER-REQ-103). */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const roles = await asUser(user, async (c) =>
    (
      await c.query<{ name: string; permissions: string[] }>(
        `SELECT r.name, array(SELECT rp.permission FROM kernel.role_permission rp WHERE rp.role_key = r.key ORDER BY rp.permission) AS permissions
           FROM kernel.user_role ur JOIN kernel.role r ON r.key = ur.role_key WHERE ur.user_id = $1 ORDER BY r.name`,
        [user.userId],
      )
    ).rows,
  );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>My profile</h1>
          <p>{user.email}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <form action={renameAction} className="card form">
        <div className="card-head"><h2>Name</h2><span className="muted small">shown on tasks, records and signatures (earlier signatures keep your user id)</span></div>
        <label className="field">Display name<input name="displayName" defaultValue={user.displayName} required /></label>
        <p className="small muted">Your e-mail address is your sign-in name; an administrator can change it.</p>
        <button type="submit">Save name</button>
      </form>
      <form action={changePasswordAction} className="card form">
        <div className="card-head"><h2>Password</h2><span className="muted small">also your e-signature password</span></div>
        <label className="field">Current password<input type="password" name="currentPassword" autoComplete="current-password" required /></label>
        <div className="form-row">
          <label className="field">New password (at least {MIN_PASSWORD_LENGTH} characters)<input type="password" name="newPassword" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required /></label>
          <label className="field">Repeat the new password<input type="password" name="confirmPassword" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required /></label>
        </div>
        <button type="submit">Change password</button>
      </form>
      <div className="card">
        <div className="card-head"><h2>My roles</h2><span className="muted small">assigned by an administrator</span></div>
        {roles.length === 0 ? <p className="muted">No roles.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Role</th><th>Permissions</th></tr></thead>
            <tbody>{roles.map((r) => <tr key={r.name}><td data-label="Role">{r.name}</td><td data-label="Permissions"><span className="small muted">{r.permissions.join(", ") || "—"}</span></td></tr>)}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
