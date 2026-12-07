"use server";
// PROTOTYPE server actions for change control (MGT): parse forms, call @qms/mgt, redirect with a message.
import { actOnChange, addAction, assessChange, cancelAction, completeAction, raiseChange, type ChangeAction } from "@qms/mgt";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const lines = (f: FormData, k: string) => text(f, k).split(/\n|,/).map((l) => l.trim()).filter(Boolean);
const password = (f: FormData) => ({ password: String(f.get("password") ?? "") });

/** Runs a change action and redirects to the change page with the outcome. */
async function onChange(changeId: string, okText: string, run: () => Promise<string | null>): Promise<never> {
  let target: string;
  try {
    const refused = await run();
    target = withParam(`/changes/${changeId}`, refused === null ? "ok" : "error", refused ?? okText);
    if (refused === null) await afterAction();
  } catch (e) {
    target = withParam(`/changes/${changeId}`, "error", message(e));
  }
  redirect(target);
}

export async function raiseChangeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      raiseChange(c, {
        typeCode: text(form, "typeCode"),
        title: text(form, "title"),
        description: text(form, "description"),
        reason: text(form, "reason"),
        impacted: lines(form, "impacted"),
        riskAssessment: text(form, "riskAssessment"),
        targetDate: text(form, "targetDate"),
        resources: text(form, "resources"),
      }),
    );
    target = withParam(`/changes/${r.changeId}`, "ok", `Raised ${r.number} (draft). Submit it for impact assessment when ready.`);
  } catch (e) {
    target = withParam("/changes", "error", message(e));
  }
  redirect(target);
}

const DONE: Record<ChangeAction, string> = {
  submit: "Submitted for impact assessment.",
  approve: "Approved for implementation; the action checklist was generated.",
  reject: "Rejected.",
  close: "Closed.",
  cancel: "Cancelled.",
};

export async function changeWorkflowAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const changeId = text(form, "changeId");
  const action = text(form, "action") as ChangeAction;
  const reason = text(form, "reason");
  const closureEvidence = text(form, "closureEvidence");
  await onChange(changeId, DONE[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) =>
      actOnChange(c, { gates: qms().gates, verifier: verifierFor(user) }, {
        changeId,
        action,
        ...(action === "cancel" ? {} : { signature: { credentials: password(form) } }),
        ...(reason ? { reason } : {}),
        ...(closureEvidence ? { closureEvidence } : {}),
      }),
    );
    return r.ok ? null : r.message;
  });
}

export async function assessChangeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const changeId = text(form, "changeId");
  const comments = text(form, "comments");
  await onChange(changeId, "Impact assessment signed.", async () => {
    const r = await asUser(user, (c) =>
      assessChange(c, verifierFor(user), {
        changeId,
        functionKey: text(form, "functionKey"),
        qmsImpact: text(form, "qmsImpact"),
        deviceImpact: text(form, "deviceImpact"),
        authorityNotification: text(form, "authorityNotification") === "yes",
        ...(comments ? { comments } : {}),
        credentials: password(form),
      }),
    );
    return r.ok ? null : r.message;
  });
}

export async function addChangeActionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const changeId = text(form, "changeId");
  const docNumber = text(form, "docNumber");
  await onChange(changeId, "Action added.", async () => {
    await asUser(user, (c) =>
      addAction(c, {
        changeId,
        kind: text(form, "kind") as "document" | "training" | "validation" | "other",
        title: text(form, "title"),
        ownerUserId: text(form, "ownerUserId"),
        dueDate: text(form, "dueDate"),
        ...(docNumber ? { docNumber } : {}),
      }),
    );
    return null;
  });
}

export async function finishChangeActionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const changeId = text(form, "changeId");
  const actionId = text(form, "actionId");
  const cancel = text(form, "mode") === "cancel";
  await onChange(changeId, cancel ? "Action cancelled." : "Action completed.", async () => {
    await asUser(user, (c) => (cancel ? cancelAction(c, { actionId, reason: text(form, "evidence") }) : completeAction(c, { actionId, evidence: text(form, "evidence") })));
    return null;
  });
}
