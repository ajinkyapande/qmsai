"use server";
// PROTOTYPE server actions for organisation, RACI, MR and the communication log (MGT part 3).
import { appointManagementRepresentative, approveOrganisation, definePosition, defineProcess, recordCommunication, setRaci } from "@qms/mgt";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const all = (f: FormData, k: string) => f.getAll(k).map((v) => String(v).trim()).filter(Boolean);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const password = (f: FormData) => ({ password: String(f.get("password") ?? "") });

async function run(path: string, fn: () => Promise<string>): Promise<never> {
  let target: string;
  try {
    target = withParam(path, "ok", await fn());
    await afterAction();
  } catch (e) {
    target = withParam(path, "error", message(e));
  }
  redirect(target);
}

export async function definePositionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const department = text(form, "department");
  const reportsTo = text(form, "reportsTo");
  await run("/organisation", async () => {
    await asUser(user, (c) =>
      definePosition(c, {
        key: text(form, "key"),
        title: text(form, "title"),
        ...(department ? { department } : {}),
        ...(reportsTo ? { reportsTo } : {}),
        roleKeys: all(form, "roleKeys"),
        holderIds: all(form, "holderIds"),
      }),
    );
    return `Position ${text(form, "title")} saved.`;
  });
}

export async function defineProcessAction(form: FormData): Promise<void> {
  const user = await currentUser();
  await run("/organisation", async () => {
    await asUser(user, (c) => defineProcess(c, { key: text(form, "key"), name: text(form, "name") }));
    return `Process ${text(form, "name")} saved.`;
  });
}

export async function setRaciAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const letters: Record<string, "R" | "A" | "C" | "I"> = {};
  for (const [k, v] of form.entries()) {
    if (k.startsWith("letter_") && String(v) !== "") letters[k.slice("letter_".length)] = String(v) as "R" | "A" | "C" | "I";
  }
  await run("/organisation", async () => {
    await asUser(user, (c) => setRaci(c, { processKey: text(form, "processKey"), letters }));
    return "RACI saved.";
  });
}

export async function approveOrganisationAction(form: FormData): Promise<void> {
  const user = await currentUser();
  await run("/organisation", async () => {
    const r = await asUser(user, (c) => approveOrganisation(c, verifierFor(user), { reason: text(form, "reason"), credentials: password(form) }));
    if (!r.ok) throw new Error(r.message);
    return `Organisation version ${r.version} approved.`;
  });
}

export async function appointMrAction(form: FormData): Promise<void> {
  const user = await currentUser();
  await run("/organisation", async () => {
    const r = await asUser(user, (c) => appointManagementRepresentative(c, verifierFor(user), { userId: text(form, "userId"), startDate: text(form, "startDate"), credentials: password(form) }));
    if (!r.ok) throw new Error(r.message);
    return "Management Representative appointed.";
  });
}

export async function recordCommunicationAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const decisions = text(form, "decisions");
  const correctsId = text(form, "correctsId");
  const correctionReason = text(form, "correctionReason");
  await run("/communications", async () => {
    await asUser(user, (c) =>
      recordCommunication(c, {
        occurredOn: text(form, "occurredOn"),
        kind: text(form, "kind") as "meeting" | "notice" | "other",
        subject: text(form, "subject"),
        participantIds: all(form, "participantIds"),
        summary: text(form, "summary"),
        ...(decisions ? { decisions } : {}),
        ...(correctsId ? { correctsId } : {}),
        ...(correctionReason ? { correctionReason } : {}),
      }),
    );
    return correctsId ? "Correction recorded." : "Entry recorded.";
  });
}
