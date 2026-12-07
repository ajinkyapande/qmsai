"use server";
// PROTOTYPE server action for the first password change after a temporary password (AUTH-REQ-011).
import { MIN_PASSWORD_LENGTH } from "@qms/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser, qms } from "../lib/server";
import { errorQuery } from "../lib/errors";

const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built

export async function firstPasswordAction(form: FormData): Promise<void> {
  const user = await currentUser({ allowTemporaryPassword: true });
  const current = String(form.get("currentPassword") ?? "");
  const next = String(form.get("newPassword") ?? "");
  const confirm = String(form.get("confirmPassword") ?? "");
  let target: string;
  if (next !== confirm) target = withParam("/change-password", "error", "The two new passwords do not match.");
  else if (next.length < MIN_PASSWORD_LENGTH) target = withParam("/change-password", "error", `The new password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
  else if (next === current) target = withParam("/change-password", "error", "Choose a password that is different from the temporary one.");
  else {
    try {
      await qms().auth.api.changePassword({ body: { currentPassword: current, newPassword: next, revokeOtherSessions: true }, headers: await headers() });
      await qms().users.clearMustChangePassword(user.email);
      target = withParam("/login", "ok", "Your password is set. Sign in with your new password.");
    } catch (e) {
      target = withParam("/change-password", "error", /invalid|password/i.test(message(e)) ? "The temporary password is not correct." : message(e));
    }
  }
  redirect(target);
}
