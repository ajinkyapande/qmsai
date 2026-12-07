"use server";
// PROTOTYPE server actions for quality policy and objectives (MGT part 2): parse forms, call @qms/mgt, redirect.
import { acknowledgePolicy, configureObjectives, defineObjective, publishQualityPolicy, recordMeasurement, updateObjective, type ObjectiveFields } from "@qms/mgt";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const num = (f: FormData, k: string) => (text(f, k) === "" ? Number.NaN : Number(text(f, k)));

async function run(path: string, okText: (r: unknown) => string, fn: () => Promise<unknown>): Promise<never> {
  let target: string;
  try {
    const r = await fn();
    target = withParam(path, "ok", okText(r));
    await afterAction();
  } catch (e) {
    target = withParam(path, "error", message(e));
  }
  redirect(target);
}

export async function publishPolicyAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const due = text(form, "reviewDueDate");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      publishQualityPolicy(c, verifierFor(user), { statement: text(form, "statement"), ...(due ? { reviewDueDate: due } : {}), credentials: { password: String(form.get("password") ?? "") } }),
    );
    target = r.ok ? withParam("/policy", "ok", `Published quality policy version ${r.version}; everyone is asked to confirm it.`) : withParam("/policy", "error", r.message);
    if (r.ok) await afterAction();
  } catch (e) {
    target = withParam("/policy", "error", message(e));
  }
  redirect(target);
}

export async function acknowledgePolicyAction(form: FormData): Promise<void> {
  const user = await currentUser();
  await run("/policy", () => "Thank you: your confirmation is recorded.", () => asUser(user, (c) => acknowledgePolicy(c, { version: Number(text(form, "version")) })));
}

function objectiveFields(form: FormData): Omit<ObjectiveFields, "ref"> {
  const department = text(form, "department");
  return {
    statement: text(form, "statement"),
    metric: text(form, "metric"),
    unit: text(form, "unit"),
    direction: text(form, "direction") as "higher" | "lower",
    target: num(form, "target"),
    ownerUserId: text(form, "ownerUserId"),
    ...(department ? { department } : {}),
    period: text(form, "period") as ObjectiveFields["period"],
    startDate: text(form, "startDate"),
    endDate: text(form, "endDate"),
  };
}

export async function defineObjectiveAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const id = await asUser(user, (c) => defineObjective(c, { ref: text(form, "ref"), ...objectiveFields(form) }));
    target = withParam(`/objectives/${id}`, "ok", `Objective ${text(form, "ref")} defined.`);
  } catch (e) {
    target = withParam("/objectives", "error", message(e));
  }
  redirect(target);
}

export async function updateObjectiveAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const objectiveId = text(form, "objectiveId");
  await run(`/objectives/${objectiveId}`, () => "Objective updated.", () =>
    asUser(user, (c) => updateObjective(c, { objectiveId, reason: text(form, "reason"), active: text(form, "active") !== "no", ...objectiveFields(form) })),
  );
}

export async function recordMeasurementAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const objectiveId = text(form, "objectiveId");
  const comment = text(form, "comment");
  const reason = text(form, "reason");
  await run(`/objectives/${objectiveId}`, (r) => `Value recorded: ${String(r)}.`, () =>
    asUser(user, (c) => recordMeasurement(c, { objectiveId, periodStart: text(form, "periodStart"), actual: num(form, "actual"), ...(comment ? { comment } : {}), ...(reason ? { reason } : {}) })),
  );
}

export async function configureObjectivesAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const amber = text(form, "amberBandPercent");
  const after = text(form, "escalateAfterRedPeriods");
  const perm = text(form, "escalateToPermission");
  await run("/objectives", () => "Rating rules saved.", () =>
    asUser(user, (c) =>
      configureObjectives(c, {
        amberBandPercent: amber === "" ? null : Number(amber),
        escalateAfterRedPeriods: after === "" ? null : Number(after),
        escalateToPermission: perm === "" ? null : perm,
      }),
    ),
  );
}
