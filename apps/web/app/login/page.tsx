import { ThemeToggle } from "../../components/theme-toggle";
import { Flash } from "../../components/ui";
import { signIn } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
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
            <Flash error={error} />
            <form action={signIn} className="form">
              <label className="field">E-mail
                <input name="email" type="email" required autoComplete="username" defaultValue="author@demo.local" />
              </label>
              <label className="field">Password
                <input name="password" type="password" required autoComplete="current-password" />
              </label>
              <button type="submit">Sign in</button>
            </form>
            <div className="demo-users small muted">
              <span>Demo password: <code>demo-password-1</code></span>
              <span><code>author@demo.local</code> prepares · <code>checker@demo.local</code> checks</span>
              <span><code>approver@demo.local</code> approves · <code>controller@demo.local</code> administers</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
