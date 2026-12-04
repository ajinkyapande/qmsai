"use client";
import { useActionState } from "react";
import { createUserWithPasswordAction, issueTemporaryPasswordAction, type PasswordResult } from "../app/user-admin-actions";

const NONE: PasswordResult = {};

/** Shown once after a user is created or given a new password: the temporary password to hand over. */
function PasswordNotice({ result }: { result: PasswordResult }) {
  if (result.error) return <div className="alert error" role="alert">{result.error}</div>;
  if (!result.ok) return null;
  return (
    <div className="alert ok" role="status">
      <p>{result.ok}</p>
      <p>Temporary password for <strong>{result.email}</strong>: <code className="temp-password" data-testid="temporary-password">{result.temporaryPassword}</code></p>
      <p className="small">Share it with the user now. It is shown only once and is not stored anywhere readable. At their first sign-in they must choose their own password.</p>
    </div>
  );
}

/** Create a user with a temporary password (AUTH-REQ-010). */
export function CreateUserForm({ roles }: { roles: { key: string; name: string }[] }) {
  const [result, action, pending] = useActionState(createUserWithPasswordAction, NONE);
  return (
    <form action={action} className="card form" id="create">
      <div className="card-head"><h2>Create a user</h2><span className="muted small">with a temporary password you give them · no e-mail needed</span></div>
      <PasswordNotice result={result} />
      <div className="form-row">
        <label className="field">Name<input name="name" required placeholder="Neha Sharma" /></label>
        <label className="field">E-mail<input name="email" type="email" required placeholder="neha@company.com" /></label>
      </div>
      <label className="field">Temporary password (optional: leave empty and the system makes one)
        <input name="temporaryPassword" type="text" autoComplete="off" minLength={12} placeholder="at least 12 characters, or leave empty" />
      </label>
      <fieldset className="roles">
        <legend>Roles</legend>
        {roles.map((r) => (
          <label key={r.key} className="check"><input type="checkbox" name="roleKeys" value={r.key} /> {r.name}</label>
        ))}
      </fieldset>
      <button type="submit" disabled={pending}>{pending ? "Creating…" : "Create user"}</button>
    </form>
  );
}

/** Give an existing user a new temporary password (AUTH-REQ-012). */
export function IssuePasswordForm({ userId, email }: { userId: string; email: string }) {
  const [result, action, pending] = useActionState(issueTemporaryPasswordAction, NONE);
  return (
    <form action={action} className="form">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="email" value={email} />
      <PasswordNotice result={result} />
      <div className="form-row">
        <label className="field">New temporary password (leave empty to generate)
          <input name="temporaryPassword" type="text" autoComplete="off" minLength={12} />
        </label>
        <button type="submit" className="ghost" disabled={pending}>Issue new temporary password</button>
      </div>
    </form>
  );
}
