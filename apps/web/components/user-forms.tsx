"use client";
import { useActionState, useEffect, useRef } from "react";
import { RolePicker } from "./role-picker";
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
export function CreateUserForm({ groups }: { groups: { area: string; roles: { key: string; name: string; permissions?: string[] }[] }[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const typed = useRef<{ name: string; email: string; temporaryPassword: string; roles: string[] } | null>(null);
  const [result, action, pending] = useActionState(async (previous: PasswordResult, form: FormData) => {
    typed.current = { name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), temporaryPassword: String(form.get("temporaryPassword") ?? ""), roles: form.getAll("roleKeys").map(String) };
    return createUserWithPasswordAction(previous, form);
  }, NONE);
  // React empties a form after its action has run; when the action refused, what was typed is put back afterwards.
  useEffect(() => {
    if (!result.error || typed.current === null) return;
    const values = typed.current;
    const put = () => {
      const f = formRef.current;
      if (!f) return;
      (f.elements.namedItem("name") as HTMLInputElement).value = values.name;
      (f.elements.namedItem("email") as HTMLInputElement).value = values.email;
      (f.elements.namedItem("temporaryPassword") as HTMLInputElement).value = values.temporaryPassword;
      for (const box of f.querySelectorAll<HTMLInputElement>('input[name="roleKeys"]')) box.checked = values.roles.includes(box.value);
    };
    requestAnimationFrame(() => requestAnimationFrame(put));
    const late = setTimeout(put, 250);
    return () => clearTimeout(late);
  }, [result]);
  return (
    <form ref={formRef} action={action} className="card form" id="create">
      <div className="card-head"><h2>Create a user</h2><span className="muted small">with a temporary password you give them · no e-mail needed</span></div>
      <PasswordNotice result={result} />
      <div className="form-row">
        <label className="field">Name<input name="name" required placeholder="Neha Sharma" /></label>
        <label className="field">E-mail<input name="email" type="email" required placeholder="neha@company.com" /></label>
      </div>
      <label className="field">Temporary password (optional: leave empty and the system makes one)
        <input name="temporaryPassword" type="text" autoComplete="off" minLength={12} placeholder="at least 12 characters, or leave empty" />
      </label>
      <RolePicker groups={groups} />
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
