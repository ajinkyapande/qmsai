"use server";
// PROTOTYPE server actions for management review (MGT part 4).
import { actOnReview, addReviewAction, addReviewOutput, compileReviewInputs, completeReviewAction, planReview, setInputNotes, type InputClause, type OutputClause, type ReviewAction } from "@qms/mgt";
import { redirect } from "next/navigation";
import { REVIEW_INPUT_PROVIDERS } from "../lib/review-inputs";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);

async function on(path: string, okText: string, fn: () => Promise<string | null>): Promise<never> {
  let target: string;
  try {
    const refused = await fn();
    target = withParam(path, refused === null ? "ok" : "error", refused ?? okText);
    if (refused === null) await afterAction();
  } catch (e) {
    target = withParam(path, "error", message(e));
  }
  redirect(target);
}

export async function planReviewAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      planReview(c, {
        title: text(form, "title"),
        plannedDate: text(form, "plannedDate"),
        periodFrom: text(form, "periodFrom"),
        periodTo: text(form, "periodTo"),
        chairUserId: text(form, "chairUserId"),
        attendeeIds: form.getAll("attendeeIds").map(String),
      }),
    );
    await afterAction();
    target = withParam(`/reviews/${r.reviewId}`, "ok", `Planned ${r.number}. Compile the review pack next.`);
  } catch (e) {
    target = withParam("/reviews", "error", message(e));
  }
  redirect(target);
}

export async function compileAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reviewId = text(form, "reviewId");
  await on(`/reviews/${reviewId}`, "Review pack compiled from all modules.", async () => {
    await asUser(user, (c) => compileReviewInputs(c, { reviewId, providers: REVIEW_INPUT_PROVIDERS }));
    return null;
  });
}

export async function notesAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reviewId = text(form, "reviewId");
  await on(`/reviews/${reviewId}`, "Notes saved.", async () => {
    await asUser(user, (c) => setInputNotes(c, { reviewId, clause: text(form, "clause") as InputClause, notes: text(form, "notes") }));
    return null;
  });
}

export async function outputAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reviewId = text(form, "reviewId");
  await on(`/reviews/${reviewId}`, "Decision recorded.", async () => {
    await asUser(user, (c) => addReviewOutput(c, { reviewId, clause: text(form, "clause") as OutputClause, decision: text(form, "decision") }));
    return null;
  });
}

export async function reviewActionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reviewId = text(form, "reviewId");
  const actionId = text(form, "actionId");
  await on(`/reviews/${reviewId}`, actionId ? "Action completed." : "Action added.", async () => {
    if (actionId) await asUser(user, (c) => completeReviewAction(c, { actionId, evidence: text(form, "evidence") }));
    else await asUser(user, (c) => addReviewAction(c, { reviewId, outputId: text(form, "outputId"), description: text(form, "description"), ownerUserId: text(form, "ownerUserId"), dueDate: text(form, "dueDate") }));
    return null;
  });
}

export async function reviewStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reviewId = text(form, "reviewId");
  const action = text(form, "action") as ReviewAction;
  await on(`/reviews/${reviewId}`, { hold: "Minutes approved.", close: "Review closed.", cancel: "Review cancelled." }[action] ?? "Done.", async () => {
    const minutes = text(form, "minutes");
    const reason = text(form, "reason");
    const r = await asUser(user, (c) =>
      actOnReview(c, { gates: qms().gates, verifier: verifierFor(user) }, {
        reviewId,
        action,
        ...(action === "hold" ? { signature: { credentials: { password: String(form.get("password") ?? "") } } } : {}),
        ...(minutes ? { minutes } : {}),
        ...(reason ? { reason } : {}),
      }),
    );
    return r.ok ? null : r.message;
  });
}
