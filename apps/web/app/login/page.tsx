import { signIn } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="card" style={{ maxWidth: 420, margin: "40px auto" }}>
      <h2>Sign in</h2>
      {error ? <div className="error">{error}</div> : null}
      <form action={signIn} className="row" style={{ flexDirection: "column", alignItems: "stretch" }}>
        <label>
          E-mail
          <input name="email" type="email" required defaultValue="author@demo.local" />
        </label>
        <label>
          Password
          <input name="password" type="password" required />
        </label>
        <button type="submit">Sign in</button>
      </form>
      <p className="muted">
        Demo users (password <code>demo-password-1</code>): author@demo.local, checker@demo.local, approver@demo.local,
        controller@demo.local
      </p>
    </div>
  );
}
