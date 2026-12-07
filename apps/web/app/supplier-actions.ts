"use server";
// PROTOTYPE server actions for supplier quality (SUP): parse forms, call @qms/sup, redirect with a message.
import { actOnApproval, draftAgreement, evaluateSupplier, makeAgreementEffective, registerSupplier, requestApproval, reviewAgreement, terminateAgreement, updateSupplier, type ApprovalAction, type Outcome } from "@qms/sup";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const credentials = (f: FormData) => ({ password: String(f.get("password") ?? "") });

function supplierFields(form: FormData) {
  const erpCode = text(form, "erpCode");
  const classCode = text(form, "classCode");
  const classRationale = text(form, "classRationale");
  return { name: text(form, "name"), contact: text(form, "contact"), ...(erpCode ? { erpCode } : {}), ...(classCode ? { classCode } : {}), ...(classRationale ? { classRationale } : {}) };
}

/** Runs an action on a supplier page; `fn` returns a refusal message or null. */
async function onSupplier(supplierId: string, okText: string, fn: () => Promise<string | null>): Promise<never> {
  let target: string;
  try {
    const refused = await fn();
    target = withParam(`/suppliers/${supplierId}`, refused === null ? "ok" : "error", refused ?? okText);
    if (refused === null) await afterAction();
  } catch (e) {
    target = withParam(`/suppliers/${supplierId}`, "error", message(e));
  }
  redirect(target);
}

export async function registerSupplierAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const id = await asUser(user, (c) => registerSupplier(c, supplierFields(form)));
    target = withParam(`/suppliers/${id}`, "ok", `Registered ${text(form, "name")}.`);
  } catch (e) {
    target = withParam("/suppliers", "error", message(e));
  }
  redirect(target);
}

export async function updateSupplierAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const supplierId = text(form, "supplierId");
  await onSupplier(supplierId, "Supplier updated.", async () => {
    await asUser(user, (c) => updateSupplier(c, { supplierId, ...supplierFields(form) }));
    return null;
  });
}

export async function requestApprovalAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const supplierId = text(form, "supplierId");
  await onSupplier(supplierId, "Approval requested (pending).", async () => {
    await asUser(user, (c) => requestApproval(c, { supplierId, scopeKey: text(form, "scopeKey") }));
    return null;
  });
}

const DONE: Record<ApprovalAction, string> = {
  approve: "Approved.",
  condition: "Conditionally approved.",
  suspend: "Suspended.",
  release: "Released (approved again).",
  disqualify: "Disqualified.",
  discontinue: "Discontinued.",
};

export async function approvalAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const supplierId = text(form, "supplierId");
  const action = text(form, "action") as ApprovalAction;
  const reason = text(form, "reason");
  await onSupplier(supplierId, DONE[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) =>
      actOnApproval(c, { gates: qms().gates, verifier: verifierFor(user) }, { approvalId: text(form, "approvalId"), action, signature: { credentials: credentials(form) }, ...(reason ? { reason } : {}) }),
    );
    return r.ok ? null : r.message;
  });
}

export async function draftAgreementAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const supplierId = text(form, "supplierId");
  await onSupplier(supplierId, "Agreement drafted.", async () => {
    await asUser(user, (c) => draftAgreement(c, { supplierId, title: text(form, "title"), reference: text(form, "reference"), scopeKeys: form.getAll("scopeKeys").map(String) }));
    return null;
  });
}

export async function agreementAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const supplierId = text(form, "supplierId");
  const agreementId = text(form, "agreementId");
  const mode = text(form, "mode");
  await onSupplier(supplierId, mode === "effective" ? "Agreement effective." : mode === "review" ? "Agreement review recorded." : "Agreement terminated.", async () => {
    const r = await asUser(user, (c) =>
      mode === "effective"
        ? makeAgreementEffective(c, verifierFor(user), { agreementId, effectiveDate: text(form, "effectiveDate"), credentials: credentials(form) })
        : mode === "review"
          ? reviewAgreement(c, verifierFor(user), { agreementId, note: text(form, "note"), credentials: credentials(form) })
          : terminateAgreement(c, verifierFor(user), { agreementId, reason: text(form, "note"), credentials: credentials(form) }),
    );
    return r.ok ? null : r.message;
  });
}

export async function evaluateSupplierAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const supplierId = text(form, "supplierId");
  const scores: Record<string, number> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("score_")) scores[k.slice("score_".length)] = String(v).trim() === "" ? Number.NaN : Number(v);
  const outcome = text(form, "outcome");
  const comments = text(form, "comments");
  await onSupplier(supplierId, "Evaluation signed.", async () => {
    const r = await asUser(user, (c) =>
      evaluateSupplier(c, verifierFor(user), { supplierId, period: text(form, "period"), scores, ...(outcome ? { outcome: outcome as Outcome } : {}), ...(comments ? { comments } : {}), credentials: credentials(form) }),
    );
    return r.ok ? null : r.message;
  });
}
