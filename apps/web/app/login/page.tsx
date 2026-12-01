import { ThemeToggle } from "../../components/theme-toggle";
import { Flash } from "../../components/ui";
import { signIn } from "../actions";

import Link from "next/link";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  return (
    <div className="auth">
      <section className="auth-brand">
        <div className="brand">
          <span className="brand-mark">Q</span>
          <span>QMS</span>
        </div>
        <div>
          <h1>Paperless quality, without the paperwork.</h1>
          <ul>
            <li>Controlled SOPs with Prepared → Checked → Approved e-signatures</li>
            <li>Every change in a tamper-evident audit trail</li>
            <li>Built for ISO 13485:2016</li>
          </ul>
        </div>
        <p className="small" style={{ opacity: 0.75 }}>Local prototype · demo data only</p>
      </section>
      <section className="auth-form">
        <div className="auth-card">
          <div className="card">
            <div className="card-head">
              <h2>Sign in</h2>
              <ThemeToggle />
            </div>
            <Flash error={error} ok={ok} />
            <form action={signIn} className="form">
              <label className="field">E-mail
                <input name="email" type="email" required autoComplete="username" />
              </label>
              <label className="field">Password
                <input name="password" type="password" required autoComplete="current-password" />
              </label>
              <button type="submit">Sign in</button>
            </form>
            <p className="small"><Link href="/forgot-password">Forgot your password?</Link></p>
            <p className="small muted" style={{ marginBottom: 0 }}>Accounts are created by the administrator, who sends you an invitation by e-mail.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
