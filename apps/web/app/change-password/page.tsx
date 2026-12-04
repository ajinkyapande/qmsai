import { MIN_PASSWORD_LENGTH } from "@qms/auth";
import { redirect } from "next/navigation";
import { Flash } from "../../components/ui";
import { currentUser, qms } from "../../lib/server";
import { signOut } from "../actions";
import { firstPasswordAction } from "../password-actions";

export const dynamic = "force-dynamic";

/** First sign-in with a temporary password (AUTH-REQ-011): the only page such a user can use until they choose their own. */
export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await currentUser({ allowTemporaryPassword: true });
  if (!(await qms().users.mustChangePassword(user.email))) redirect("/");
  return (
    <div className="auth">
      <section className="auth-brand">
        <div className="brand">
          <span className="brand-mark">Q</span>
          <span>QMS</span>
        </div>
        <div>
          <h1>Choose your own password.</h1>
          <ul>
            <li>Your administrator gave you a temporary password.</li>
            <li>Nobody else should know your password, so you set it now.</li>
            <li>You do this once; later you can change it on your profile.</li>
          </ul>
        </div>
      </section>
      <section className="auth-form">
        <div className="auth-card">
          <div className="card">
            <div className="card-head"><h2>Set your password</h2></div>
            <p className="small">Signed in as <strong>{user.displayName}</strong> ({user.email}).</p>
            <Flash error={error} />
            <form action={firstPasswordAction} className="form">
              <label className="field">Temporary password (the one you were given)
                <input name="currentPassword" type="password" required autoComplete="current-password" />
              </label>
              <label className="field">New password (at least {MIN_PASSWORD_LENGTH} characters)
                <input name="newPassword" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" />
              </label>
              <label className="field">Repeat the new password
                <input name="confirmPassword" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" />
              </label>
              <button type="submit">Save my password</button>
            </form>
            <form action={signOut}><button type="submit" className="ghost">Sign out</button></form>
          </div>
        </div>
      </section>
    </div>
  );
}
