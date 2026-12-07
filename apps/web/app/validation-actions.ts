"use server";
// PROTOTYPE server actions for validation (VAL part 1).
import { approveValidation, changeSoftwareVersion, recordStage, registerItem, retireItem, triggerRevalidation, type ItemFields, type Stage } from "@qms/val";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => (text(f, k) === "" ? undefined : text(f, k));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const credentials = (f: FormData) => ({ password: String(f.get("password") ?? "") });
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

export async function registerItemAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const lines = (k: string) => text(form, k).split("\n").map((l) => l.trim()).filter(Boolean);
  let target: string;
  try {
    const fields = clean({
      kind: text(form, "kind") as ItemFields["kind"],
      name: text(form, "name"),
      description: text(form, "description"),
      ownerUserId: text(form, "ownerUserId"),
      equipment: text(form, "equipment").split(",").map((x) => x.trim()).filter(Boolean),
      parameters: lines("parameters").map((l) => {
        const [name = "", range = ""] = l.split("|").map((x) => x.trim());
        return { name, range };
      }),
      intervalMonths: opt(form, "intervalMonths") === undefined ? undefined : Number(text(form, "intervalMonths")),
      softwareVersion: opt(form, "softwareVersion"),
      supplier: opt(form, "supplier"),
      intendedUse: opt(form, "intendedUse") as ItemFields["intendedUse"],
      riskClass: opt(form, "riskClass"),
    });
    const r = await asUser(user, (c) => registerItem(c, fields as ItemFields));
    target = withParam(`/validation/${r.itemId}`, "ok", `Registered ${r.number}. Record the validation stages next.`);
  } catch (e) {
    target = withParam("/validation", "error", message(e));
  }
  redirect(target);
}

export async function stageAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const itemId = text(form, "itemId");
  await on(`/validation/${itemId}`, "Stage recorded (signed).", async () => {
    const r = await asUser(user, (c) =>
      recordStage(c, { gates: qms().gates, verifier: verifierFor(user) }, {
        itemId,
        stage: text(form, "stage") as Stage,
        protocolRef: text(form, "protocolRef"),
        reportRef: text(form, "reportRef"),
        performedOn: text(form, "performedOn"),
        passed: text(form, "passed") === "yes",
        summary: text(form, "summary"),
        credentials: credentials(form),
      }),
    );
    return r.ok ? null : r.message;
  });
}

export async function itemStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const itemId = text(form, "itemId");
  const action = text(form, "action");
  const deps = { gates: qms().gates, verifier: verifierFor(user) };
  await on(`/validation/${itemId}`, { approve: "Validation approved.", revalidate: "Revalidation started: record the stages of the new cycle.", version: "Version recorded.", retire: "Retired." }[action] ?? "Done.", async () => {
    if (action === "approve") {
      const r = await asUser(user, (c) => approveValidation(c, deps, { itemId, credentials: credentials(form) }));
      return r.ok ? null : r.message;
    }
    if (action === "revalidate") {
      const r = await asUser(user, (c) => triggerRevalidation(c, deps, { itemId, reason: text(form, "reason") }));
      return r.ok ? null : r.message;
    }
    if (action === "version") {
      await asUser(user, (c) => changeSoftwareVersion(c, deps, { itemId, version: text(form, "version"), reason: text(form, "reason") }));
      return null;
    }
    const r = await asUser(user, (c) => retireItem(c, deps, { itemId, reason: text(form, "reason") }));
    return r.ok ? null : r.message;
  });
}
