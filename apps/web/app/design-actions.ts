"use server";
// PROTOTYPE server actions for design control (DDV part 1).
import {
  addInput, addOutput, approveInput, approveOutput, approvePlan, cancelProject, completeProject, createProject, decideChange, proposeChange,
  recordReview, recordTransfer, recordValidation, recordVerification, type InputKind,
} from "@qms/ddv";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const flag = (f: FormData, k: string) => text(f, k) === "yes";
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

/** "Concept" or "Design freeze *": one stage per line, a trailing * marks a review point. */
const stagesOf = (v: string) => v.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => (l.endsWith("*") ? { name: l.slice(0, -1).trim(), reviewPoint: true } : { name: l, reviewPoint: false }));

export async function createProjectAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const risk = text(form, "riskFileRef");
    const r = await asUser(user, (c) =>
      createProject(c, {
        name: text(form, "name"),
        intendedUse: text(form, "intendedUse"),
        managerUserId: text(form, "managerUserId"),
        plan: { stages: stagesOf(text(form, "stages")), responsibilities: text(form, "responsibilities"), resources: text(form, "resources") },
        ...(risk ? { riskFileRef: risk } : {}),
      }),
    );
    target = withParam(`/design/${r.projectId}`, "ok", `Design project ${r.number} created. Add inputs, then approve the plan.`);
  } catch (e) {
    target = withParam("/design", "error", message(e));
  }
  redirect(target);
}

export async function projectStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const projectId = text(form, "projectId");
  const action = text(form, "action");
  const deps = { gates: qms().gates, verifier: verifierFor(user) };
  await on(`/design/${projectId}`, { approve_plan: "Plan approved: development has started.", complete: "Design project completed.", cancel: "Design project cancelled." }[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) =>
      action === "approve_plan" ? approvePlan(c, deps, { projectId, credentials: credentials(form) })
      : action === "complete" ? completeProject(c, deps, { projectId, credentials: credentials(form) })
      : cancelProject(c, deps, { projectId, reason: text(form, "reason") }),
    );
    return r.ok ? null : r.message;
  });
}

export async function inputAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const projectId = text(form, "projectId");
  await on(`/design/${projectId}`, "Input recorded (draft).", async () => {
    await asUser(user, (c) => addInput(c, { projectId, ref: text(form, "ref"), kind: text(form, "kind") as InputKind, requirement: text(form, "requirement"), source: text(form, "source") }));
    return null;
  });
}

export async function outputAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const projectId = text(form, "projectId");
  await on(`/design/${projectId}`, "Output recorded (draft).", async () => {
    await asUser(user, (c) =>
      addOutput(c, { projectId, ref: text(form, "ref"), description: text(form, "description"), documentRef: text(form, "documentRef"), acceptanceCriteria: text(form, "acceptanceCriteria"), covers: form.getAll("covers").map(String) }),
    );
    return null;
  });
}

export async function approveItemAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const projectId = text(form, "projectId");
  const deps = { gates: qms().gates, verifier: verifierFor(user) };
  const kind = text(form, "kind");
  await on(`/design/${projectId}`, `Design ${kind} approved (signed).`, async () => {
    const r = await asUser(user, (c) => (kind === "input" ? approveInput(c, deps, { inputId: text(form, "id"), credentials: credentials(form) }) : approveOutput(c, deps, { outputId: text(form, "id"), credentials: credentials(form) })));
    return r.ok ? null : r.message;
  });
}

export async function recordAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const projectId = text(form, "projectId");
  const deps = { gates: qms().gates, verifier: verifierFor(user) };
  const kind = text(form, "kind");
  const c0 = credentials(form);
  await on(`/design/${projectId}`, "Recorded (signed).", async () => {
    const r = await asUser(user, (c) => {
      if (kind === "review") return recordReview(c, deps, { projectId, stage: text(form, "stage"), participants: form.getAll("participants").map(String), findings: text(form, "findings"), decision: text(form, "decision") as "proceed" | "actions_required", credentials: c0 });
      if (kind === "verification")
        return recordVerification(c, deps, { inputId: text(form, "inputId"), method: text(form, "method"), criteria: text(form, "criteria"), sampleRationale: text(form, "sampleRationale"), protocolRef: text(form, "protocolRef"), reportRef: text(form, "reportRef"), performedOn: text(form, "performedOn"), passed: flag(form, "passed"), summary: text(form, "summary"), credentials: c0 });
      if (kind === "validation") {
        const evaluationRef = text(form, "evaluationRef");
        return recordValidation(c, deps, { projectId, representativeProduct: text(form, "representativeProduct"), rationale: text(form, "rationale"), ...(evaluationRef ? { evaluationRef } : {}), reportRef: text(form, "reportRef"), performedOn: text(form, "performedOn"), passed: flag(form, "passed"), summary: text(form, "summary"), credentials: c0 });
      }
      return recordTransfer(c, deps, { projectId, item: text(form, "item"), passed: flag(form, "passed"), notes: text(form, "notes"), credentials: c0 });
    });
    return r.ok ? null : r.message;
  });
}

export async function changeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const projectId = text(form, "projectId");
  const deps = { gates: qms().gates, verifier: verifierFor(user) };
  const decision = text(form, "decision");
  await on(`/design/${projectId}`, decision === "" ? "Design change proposed." : `Design change ${decision}.`, async () => {
    if (decision === "") {
      const changeRef = text(form, "changeRef");
      await asUser(user, (c) =>
        proposeChange(c, { projectId, description: text(form, "description"), significance: text(form, "significance"), effectDelivered: text(form, "effectDelivered"), effectRisk: text(form, "effectRisk"), needsVerification: flag(form, "needsVerification"), needsValidation: flag(form, "needsValidation"), ...(changeRef ? { changeRef } : {}) }),
      );
      return null;
    }
    const r = await asUser(user, (c) => decideChange(c, deps, { changeId: text(form, "changeId"), decision: decision as "approved" | "rejected", reason: text(form, "reason"), credentials: credentials(form) }));
    return r.ok ? null : r.message;
  });
}
