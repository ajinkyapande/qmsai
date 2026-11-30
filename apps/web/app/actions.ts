"use server";
// PROTOTYPE server actions: parse forms, call tested packages, redirect with a message. No business rules here.
import { actOnRevision, completePeriodicReview, createDocument, saveSection, startRevision, type RevisionAction } from "@qms/doc";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { asUser, currentUser, qms, verifierFor } from "../lib/server";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const withParam = (path: string, key: string, value: string) => `${path}?${key}=${encodeURIComponent(value)}`;

export async function signIn(form: FormData): Promise<void> {
  let failed = "";
  try {
    await qms().auth.api.signInEmail({ body: { email: text(form, "email"), password: String(form.get("password") ?? "") }, headers: await headers() });
  } catch (e) {
    failed = message(e);
  }
  redirect(failed ? withParam("/login", "error", `Sign-in failed: ${failed}`) : "/");
}

export async function signOut(): Promise<void> {
  await qms().auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function createDocumentAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const department = text(form, "department");
  let target: string;
  try {
    const created = await asUser(user, (c) =>
      createDocument(c, { typeCode: text(form, "typeCode"), title: text(form, "title"), ...(department ? { department } : {}) }),
    );
    target = withParam(`/documents/${created.revisionId}`, "ok", `Created ${created.docNumber} revision 00 (draft).`);
  } catch (e) {
    target = withParam("/documents", "error", message(e));
  }
  redirect(target);
}

function parseSection(contentType: string, raw: string): unknown {
  const lines = raw.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  if (contentType === "list") return lines;
  if (contentType === "procedure") {
    return lines.map((l) => {
      const space = l.indexOf(" ");
      return space < 0 ? { number: l, text: "" } : { number: l.slice(0, space), text: l.slice(space + 1).trim() };
    });
  }
  return raw.trim();
}

export async function saveSectionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const sectionKey = text(form, "sectionKey");
  const notApplicable = form.get("notApplicable") === "on";
  let target: string;
  try {
    await asUser(user, (c) =>
      saveSection(c, {
        revisionId,
        sectionKey,
        expectedLockVersion: Number(text(form, "lockVersion")),
        ...(notApplicable ? { notApplicable: true } : { content: parseSection(text(form, "contentType"), String(form.get("value") ?? "")) }),
      }),
    );
    target = withParam(`/documents/${revisionId}`, "ok", `Saved section ${sectionKey}.`) + `#s-${sectionKey}`;
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e)) + `#s-${sectionKey}`;
  }
  redirect(target);
}

export async function revisionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const action = text(form, "action") as RevisionAction;
  const password = String(form.get("password") ?? "");
  const reason = text(form, "reason");
  const effectiveDate = text(form, "effectiveDate");
  const result = await asUser(user, (c) =>
    actOnRevision(
      c,
      { gates: qms().gates, verifier: verifierFor(user) },
      {
        revisionId,
        action,
        ...(reason ? { reason } : {}),
        ...(password ? { signature: { credentials: { password } } } : {}),
        ...(effectiveDate ? { effectiveDate } : {}),
      },
    ),
  );
  const target = result.ok
    ? withParam(`/documents/${revisionId}`, "ok", `"${action}" done — status is now ${result.status}.`)
    : withParam(
        `/documents/${revisionId}`,
        "error",
        `"${action}" refused (${result.code}): ${result.message}${result.missing ? `\nMissing sections: ${result.missing.join(", ")}` : ""}`,
      );
  redirect(target);
}

export async function startRevisionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const documentId = text(form, "documentId");
  const from = text(form, "fromRevisionId");
  let target: string;
  try {
    const next = await asUser(user, (c) =>
      startRevision(c, {
        documentId,
        changeType: text(form, "changeType") as "substantive" | "periodic_no_change",
        reason: text(form, "reason"),
      }),
    );
    target = withParam(`/documents/${next.revisionId}`, "ok", `Started revision ${String(next.revisionNo).padStart(2, "0")} (draft).`);
  } catch (e) {
    target = withParam(`/documents/${from}`, "error", message(e));
  }
  redirect(target);
}

export async function periodicReviewAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const outcome = text(form, "outcome") as "no_change" | "revision_needed";
  const comment = text(form, "comment");
  let target: string;
  try {
    const result = await asUser(user, (c) =>
      completePeriodicReview(c, verifierFor(user), {
        revisionId,
        outcome,
        ...(comment ? { comment } : {}),
        credentials: { password: String(form.get("password") ?? "") },
      }),
    );
    if (!result.ok) target = withParam(`/documents/${revisionId}`, "error", `Periodic review refused (${result.code}): ${result.message}`);
    else if (result.newRevisionId) target = withParam(`/documents/${result.newRevisionId}`, "ok", "Periodic review recorded. A new revision draft was opened.");
    else target = withParam(`/documents/${revisionId}`, "ok", `Periodic review recorded. Next review due ${result.nextDueDate}.`);
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(target);
}
