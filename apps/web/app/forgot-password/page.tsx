import Link from "next/link";
import { Flash } from "../../components/ui";
import { forgotPasswordAction } from "../actions";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { ok } = await searchParams;
  return (
    <div className="auth single">
      <section className="auth-form">
        <div className="auth-card">
          <div className="card">
            <div className="card-head"><h2>Forgot your password?</h2></div>
            <Flash ok={ok} />
            <form action={forgotPasswordAction} className="form">
              <label className="field">E-mail<input name="email" type="email" required autoComplete="username" /></label>
              <button type="submit">Send me a link</button>
            </form>
            <p className="small"><Link href="/login">← Back to sign in</Link></p>
          </div>
        </div>
      </section>
    </div>
  );
}
