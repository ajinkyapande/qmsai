import Link from "next/link";
import { Flash } from "../../components/ui";
import { resetPasswordAction } from "../actions";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <div className="auth single">
      <section className="auth-form">
        <div className="auth-card">
          <div className="card">
            <div className="card-head"><h2>Choose your password</h2></div>
            <Flash error={error ?? (token ? undefined : "This link is incomplete. Open the link from your e-mail again.")} />
            {token ? (
              <form action={resetPasswordAction} className="form">
                <input type="hidden" name="token" value={token} />
                <label className="field">New password (at least 12 characters)<input name="password" type="password" required minLength={12} autoComplete="new-password" /></label>
                <label className="field">Repeat the password<input name="confirm" type="password" required minLength={12} autoComplete="new-password" /></label>
                <button type="submit">Save password</button>
              </form>
            ) : null}
            <p className="small muted">This password is also your electronic signature. Keep it to yourself.</p>
            <p className="small"><Link href="/forgot-password">Request a new link</Link> · <Link href="/login">Sign in</Link></p>
          </div>
        </div>
      </section>
    </div>
  );
}
