"use server";
// PROTOTYPE server actions for nonconformance and CAPA (QEV): parse forms, call @qms/qev, redirect with a message.
import { actOnAudit, actOnCapa, actOnNc, addCapaAction, addChecklistItem, addFinding, answerChecklistItem, completeCapaAction, planAudit, raiseCapa, raiseNc, recordReworkVerification, setRootCause, type AuditAction, type CapaAction, type Disposition, type Grade, type NcActionInput } from "@qms/qev";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => (text(f, k) === "" ? undefined : text(f, k));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const signature = (f: FormData) => ({ credentials: { password: String(f.get("password") ?? "") } });
/** Drops undefined fields (the packages use exact optional properties). */
const clean = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };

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

export async function raiseNcAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      raiseNc(c, clean({
        description: text(form, "description"),
        stage: text(form, "stage") as "incoming",
        product: text(form, "product"),
        lotRef: opt(form, "lotRef"),
        quantity: opt(form, "quantity"),
        department: opt(form, "department"),
        severityCode: text(form, "severityCode"),
        supplierRef: opt(form, "supplierRef"),
      })),
    );
    await afterAction();
    target = withParam(`/quality/nc/${r.ncId}`, "ok", `Raised ${r.number}. QA has been notified.`);
  } catch (e) {
    target = withParam("/quality", "error", message(e));
  }
  redirect(target);
}

export async function ncStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const ncId = text(form, "ncId");
  const action = text(form, "action");
  const input: NcActionInput =
    action === "evaluate"
      ? clean({ action, investigationNeeded: text(form, "investigationNeeded") === "yes", investigationNote: opt(form, "investigationNote"), externalParty: opt(form, "externalParty"), customerNotification: opt(form, "customerNotification"), fieldAction: opt(form, "fieldAction") })
      : action === "disposition"
        ? clean({ action, disposition: text(form, "disposition") as Disposition, justification: opt(form, "justification"), regulatoryConfirmed: text(form, "regulatoryConfirmed") === "yes", reworkProcedure: opt(form, "reworkProcedure") })
        : action === "cancel"
          ? { action, reason: text(form, "reason") }
          : { action: "close" };
  await on(`/quality/nc/${ncId}`, { evaluate: "Evaluation signed.", disposition: "Disposition signed.", close: "Nonconformance closed.", cancel: "Cancelled." }[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) => actOnNc(c, { gates: qms().gates, verifier: verifierFor(user) }, { ncId, ...input, ...(action === "cancel" ? {} : { signature: signature(form) }) }));
    return r.ok ? null : r.message;
  });
}

export async function reworkVerificationAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const ncId = text(form, "ncId");
  await on(`/quality/nc/${ncId}`, "Re-verification recorded.", async () => {
    await asUser(user, (c) => recordReworkVerification(c, { ncId, result: text(form, "result"), passed: text(form, "passed") === "yes" }));
    return null;
  });
}

export async function raiseCapaAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const ncId = opt(form, "ncId");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      raiseCapa(c, clean({
        kind: text(form, "kind") as "corrective",
        sourceType: (ncId ? "nc" : text(form, "sourceType")) as "nc",
        sourceRef: opt(form, "sourceRef"),
        ncId,
        problem: text(form, "problem"),
        severityCode: opt(form, "severityCode"),
        department: opt(form, "department"),
        ownerUserId: text(form, "ownerUserId"),
      })),
    );
    await afterAction();
    target = withParam(`/quality/capa/${r.capaId}`, "ok", `Raised ${r.number}. The owner has been notified.`);
  } catch (e) {
    target = withParam(ncId ? `/quality/nc/${ncId}` : "/quality", "error", message(e));
  }
  redirect(target);
}

export async function rootCauseAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const capaId = text(form, "capaId");
  await on(`/quality/capa/${capaId}`, "Root cause saved.", async () => {
    await asUser(user, (c) => setRootCause(c, { capaId, method: text(form, "method") as "5_why", rootCause: text(form, "rootCause") }));
    return null;
  });
}

export async function addCapaActionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const capaId = text(form, "capaId");
  await on(`/quality/capa/${capaId}`, "Action added.", async () => {
    await asUser(user, (c) => addCapaAction(c, { capaId, description: text(form, "description"), ownerUserId: text(form, "ownerUserId"), dueDate: text(form, "dueDate") }));
    return null;
  });
}

export async function completeCapaActionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const capaId = text(form, "capaId");
  await on(`/quality/capa/${capaId}`, "Action completed.", async () => {
    await asUser(user, (c) => completeCapaAction(c, { actionId: text(form, "actionId"), evidence: text(form, "evidence") }));
    return null;
  });
}

const CAPA_DONE: Record<CapaAction, string> = {
  submit_plan: "Plan submitted for QA review.",
  approve_plan: "Plan approved.",
  return_plan: "Plan returned to investigation.",
  complete: "Implementation complete; effectiveness check scheduled.",
  effective: "Effectiveness confirmed.",
  not_effective: "Not effective: CAPA re-opened.",
  close: "CAPA closed.",
  cancel: "CAPA cancelled.",
};

export async function capaStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const capaId = text(form, "capaId");
  const action = text(form, "action") as CapaAction;
  const signed = ["approve_plan", "effective", "not_effective", "close"].includes(action);
  await on(`/quality/capa/${capaId}`, CAPA_DONE[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) =>
      actOnCapa(c, { gates: qms().gates, verifier: verifierFor(user) }, clean({ capaId, action, signature: signed ? signature(form) : undefined, reason: opt(form, "reason"), checkDue: opt(form, "checkDue"), note: opt(form, "note") })),
    );
    return r.ok ? null : r.message;
  });
}

export async function planAuditAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      planAudit(c, {
        title: text(form, "title"),
        kind: text(form, "kind") as "planned",
        scope: text(form, "scope"),
        clauses: text(form, "clauses").split(",").map((x) => x.trim()).filter(Boolean),
        plannedDate: text(form, "plannedDate"),
        auditorUserId: text(form, "auditorUserId"),
        auditeeDepartment: text(form, "auditeeDepartment"),
        auditeeIds: form.getAll("auditeeIds").map(String),
      }),
    );
    await afterAction();
    target = withParam(`/quality/audit/${r.auditId}`, "ok", `Planned ${r.number}. The auditor has been notified.`);
  } catch (e) {
    target = withParam("/quality/audits", "error", message(e));
  }
  redirect(target);
}

export async function checklistItemAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const auditId = text(form, "auditId");
  await on(`/quality/audit/${auditId}`, "Question added.", async () => {
    await asUser(user, (c) => addChecklistItem(c, clean({ auditId, question: text(form, "question"), reference: opt(form, "reference") })));
    return null;
  });
}

export async function answerItemAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const auditId = text(form, "auditId");
  await on(`/quality/audit/${auditId}`, "Answer recorded.", async () => {
    await asUser(user, (c) => answerChecklistItem(c, { itemId: text(form, "itemId"), result: text(form, "result") as "conforms", evidence: text(form, "evidence") }));
    return null;
  });
}

export async function findingAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const auditId = text(form, "auditId");
  await on(`/quality/audit/${auditId}`, "Finding recorded.", async () => {
    await asUser(user, (c) => addFinding(c, clean({ auditId, grade: text(form, "grade") as Grade, description: text(form, "description"), reference: opt(form, "reference") })));
    return null;
  });
}

export async function auditStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const auditId = text(form, "auditId");
  const action = text(form, "action") as AuditAction;
  const path = `/quality/audit/${auditId}`;
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      actOnAudit(c, { gates: qms().gates, verifier: verifierFor(user) }, clean({ auditId, action, signature: action === "cancel" ? undefined : signature(form), reason: opt(form, "reason"), summary: opt(form, "summary") })),
    );
    if (r.ok) {
      await afterAction();
      const done = { start: "Audit started (independence declared).", report: "Audit report issued.", close: "Audit closed.", cancel: "Audit cancelled." }[action];
      target = withParam(path, "ok", r.capasRaised.length > 0 ? `${done} CAPAs raised: ${r.capasRaised.join(", ")}.` : done);
    } else {
      target = withParam(path, "error", r.message);
    }
  } catch (e) {
    target = withParam(path, "error", message(e));
  }
  redirect(target);
}
