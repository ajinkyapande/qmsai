"use server";
// PROTOTYPE server actions for production (OPS part 1).
import { completeBatch, decideBatch, openBatch, recordDispatch, recordMaterial, recordStep, resolveDeviation } from "@qms/ops";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { STEP_CHECKS } from "../lib/step-checks";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => (text(f, k) === "" ? Number.NaN : Number(text(f, k)));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const credentials = (f: FormData) => ({ password: String(f.get("password") ?? "") });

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

export async function openBatchAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) => openBatch(c, { productCode: text(form, "productCode"), plannedQuantity: num(form, "plannedQuantity"), unit: text(form, "unit") }));
    target = withParam(`/production/${r.batchId}`, "ok", `Batch ${r.number} opened; the lot is in quarantine.`);
  } catch (e) {
    target = withParam("/production", "error", message(e));
  }
  redirect(target);
}

export async function stepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const batchId = text(form, "batchId");
  const values: Record<string, number> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("v:")) values[k.slice(2)] = String(v).trim() === "" ? Number.NaN : Number(v);
  const notes = text(form, "notes");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      recordStep(c, { verifier: verifierFor(user), checks: STEP_CHECKS }, {
        batchId,
        stepKey: text(form, "stepKey"),
        values,
        equipment: text(form, "equipment").split(",").map((x) => x.trim()).filter(Boolean),
        ...(notes ? { notes } : {}),
        credentials: credentials(form),
      }),
    );
    if (r.ok) {
      await afterAction();
      target = withParam(`/production/${batchId}`, r.deviations > 0 ? "error" : "ok", r.deviations > 0 ? `Step recorded with ${r.deviations} value(s) out of range: QA has been told.` : "Step recorded (signed).");
    } else target = withParam(`/production/${batchId}`, "error", r.message);
  } catch (e) {
    target = withParam(`/production/${batchId}`, "error", message(e));
  }
  redirect(target);
}

export async function materialAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const batchId = text(form, "batchId");
  await on(`/production/${batchId}`, "Material recorded.", async () => {
    await asUser(user, (c) => recordMaterial(c, { batchId, materialLot: text(form, "materialLot"), item: text(form, "item"), quantity: num(form, "quantity"), unit: text(form, "unit") }));
    return null;
  });
}

export async function deviationAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const batchId = text(form, "batchId");
  await on(`/production/${batchId}`, "Deviation resolved.", async () => {
    await asUser(user, (c) => resolveDeviation(c, { deviationId: text(form, "deviationId"), decision: text(form, "decision"), ncrRef: text(form, "ncrRef") }));
    return null;
  });
}

export async function batchStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const batchId = text(form, "batchId");
  const action = text(form, "action");
  const deps = { gates: qms().gates, verifier: verifierFor(user) };
  await on(`/production/${batchId}`, { complete: "Batch completed: ready for QA release.", release: "Batch released.", reject: "Batch rejected.", cancel: "Batch cancelled." }[action] ?? "Done.", async () => {
    if (action === "complete") {
      const r = await asUser(user, (c) => completeBatch(c, deps, { batchId, producedQuantity: num(form, "producedQuantity"), rejectedQuantity: num(form, "rejectedQuantity") }));
      return r.ok ? null : r.message;
    }
    const reason = text(form, "reason");
    const r = await asUser(user, (c) =>
      decideBatch(c, deps, { batchId, action: action as "release" | "reject" | "cancel", ...(reason ? { reason } : {}), ...(action === "cancel" ? {} : { credentials: credentials(form) }) }),
    );
    return r.ok ? null : r.message;
  });
}

export async function dispatchAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const batchId = text(form, "batchId");
  const documentRef = text(form, "documentRef");
  await on(`/production/${batchId}`, "Dispatch recorded.", async () => {
    await asUser(user, (c) => recordDispatch(c, { batchId, customer: text(form, "customer"), quantity: num(form, "quantity"), shippedOn: text(form, "shippedOn"), ...(documentRef ? { documentRef } : {}) }));
    return null;
  });
}
