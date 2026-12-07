"use server";
// PROTOTYPE server actions for environment monitoring (EQP part 2).
import { disposeExcursion, recordEntryCheck, recordReading } from "@qms/eqp";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);

export async function readingAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const sourceRef = text(form, "sourceRef");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      recordReading(c, { parameterKey: text(form, "parameterKey"), value: text(form, "value") === "" ? Number.NaN : Number(text(form, "value")), takenAt: text(form, "takenAt"), ...(sourceRef ? { sourceRef } : {}) }),
    );
    await afterAction();
    target = r.excursionId
      ? withParam(`/environment/excursions/${r.excursionId}`, "error", `${r.rating === "action" ? "Action" : "Alert"} limit exceeded: an excursion was opened and the QA Head notified.`)
      : withParam("/environment", "ok", "Reading recorded: within limits.");
  } catch (e) {
    target = withParam("/environment", "error", message(e));
  }
  redirect(target);
}

export async function entryCheckAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const answers: Record<string, boolean> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("q:")) answers[k.slice(2)] = String(v) === "yes";
  let target: string;
  try {
    const r = await asUser(user, (c) => recordEntryCheck(c, { areaKey: text(form, "areaKey"), person: text(form, "person"), answers }));
    target = r.admitted ? withParam("/environment", "ok", `${text(form, "person")} may enter.`) : withParam("/environment", "error", `Entry refused for ${text(form, "person")}: a checklist answer was "no". The refusal is recorded.`);
  } catch (e) {
    target = withParam("/environment", "error", message(e));
  }
  redirect(target);
}

export async function excursionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const excursionId = text(form, "excursionId");
  const ncrRef = text(form, "ncrRef");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      disposeExcursion(c, verifierFor(user), {
        excursionId,
        impact: text(form, "impact"),
        affectedBatches: text(form, "affectedBatches"),
        actions: text(form, "actions"),
        ...(ncrRef ? { ncrRef } : {}),
        credentials: { password: String(form.get("password") ?? "") },
      }),
    );
    target = r.ok ? withParam(`/environment/excursions/${excursionId}`, "ok", "Disposition signed.") : withParam(`/environment/excursions/${excursionId}`, "error", r.message);
    if (r.ok) await afterAction();
  } catch (e) {
    target = withParam(`/environment/excursions/${excursionId}`, "error", message(e));
  }
  redirect(target);
}
