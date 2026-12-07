"use server";
// PROTOTYPE server actions for the user's own profile (KER-REQ-103; password change through Better Auth).
import { MIN_PASSWORD_LENGTH } from "@qms/auth";
import { setDisplayName } from "@qms/kernel";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { asUser, currentUser, qms } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built

export async function renameAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const name = text(form, "displayName");
  let target: string;
  try {
    await asUser(user, (c) => setDisplayName(c, { userId: user.userId, displayName: name }));
    // Keep the sign-in record's name in step (shown in password-reset mails).
    await qms().auth.api.updateUser({ body: { name }, headers: await headers() });
    target = withParam("/profile", "ok", "Name updated.");
  } catch (e) {
    target = withParam("/profile", "error", message(e));
  }
  redirect(target);
}

export async function changePasswordAction(form: FormData): Promise<void> {
  await currentUser();
  const current = String(form.get("currentPassword") ?? "");
  const next = String(form.get("newPassword") ?? "");
  const confirm = String(form.get("confirmPassword") ?? "");
  let target: string;
  if (next !== confirm) target = withParam("/profile", "error", "The new passwords do not match.");
  else if (next.length < MIN_PASSWORD_LENGTH) target = withParam("/profile", "error", `The new password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
  else {
    try {
      await qms().auth.api.changePassword({ body: { currentPassword: current, newPassword: next, revokeOtherSessions: true }, headers: await headers() });
      target = withParam("/profile", "ok", "Password changed. You were signed out on your other devices.");
    } catch (e) {
      target = withParam("/profile", "error", /invalid|password/i.test(message(e)) ? "The current password is not correct." : message(e));
    }
  }
  redirect(target);
}
