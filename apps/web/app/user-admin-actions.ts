"use server";
// PROTOTYPE server actions for creating users with a temporary password (AUTH-REQ-010..012). The password goes back to
// the administrator in the action's result, never in a URL, so it is not kept in history or logs.
import { revalidatePath } from "next/cache";
import { afterAction, currentUser, qms } from "../lib/server";
import { userMessage } from "../lib/errors";

export interface PasswordResult {
  ok?: string;
  error?: string;
  /** Shown once to the administrator, to share with the user. */
  temporaryPassword?: string;
  email?: string;
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => userMessage(e);

export async function createUserWithPasswordAction(_previous: PasswordResult, form: FormData): Promise<PasswordResult> {
  const admin = await currentUser();
  const email = text(form, "email");
  const typed = String(form.get("temporaryPassword") ?? "");
  try {
    const r = await qms().users.createWithTemporaryPassword(admin.userId, {
      email,
      name: text(form, "name"),
      roleKeys: form.getAll("roleKeys").map(String),
      ...(typed === "" ? {} : { temporaryPassword: typed }),
    });
    await afterAction();
    revalidatePath("/admin/users");
    return { ok: `User ${email} created.`, temporaryPassword: r.temporaryPassword, email };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function issueTemporaryPasswordAction(_previous: PasswordResult, form: FormData): Promise<PasswordResult> {
  const admin = await currentUser();
  const typed = String(form.get("temporaryPassword") ?? "");
  try {
    const r = await qms().users.issueTemporaryPassword(admin.userId, text(form, "userId"), typed === "" ? undefined : typed);
    revalidatePath("/admin/users");
    return { ok: "New temporary password issued. The old password no longer works.", temporaryPassword: r.temporaryPassword, email: text(form, "email") };
  } catch (e) {
    return { error: message(e) };
  }
}
