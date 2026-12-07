"use server";
// PROTOTYPE server actions for equipment and calibration (EQP part 1).
import { actOnEquipment, assessImpact, openOverdueAssessment, recordCalibration, recordMaintenance, registerEquipment, updateSchedule, type EquipmentAction } from "@qms/eqp";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => (text(f, k) === "" ? undefined : text(f, k));
const num = (f: FormData, k: string) => (text(f, k) === "" ? undefined : Number(text(f, k)));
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

export async function registerEquipmentAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      registerEquipment(c, clean({
        name: text(form, "name"),
        kind: text(form, "kind") as "process",
        location: text(form, "location"),
        manufacturer: opt(form, "manufacturer"),
        model: opt(form, "model"),
        serial: opt(form, "serial"),
        responsibleUserId: text(form, "responsibleUserId"),
        range: opt(form, "range"),
        accuracy: opt(form, "accuracy"),
        traceability: opt(form, "traceability"),
        calibrationMonths: num(form, "calibrationMonths"),
        maintenanceMonths: num(form, "maintenanceMonths"),
        calibrationDue: opt(form, "calibrationDue"),
        maintenanceDue: opt(form, "maintenanceDue"),
      })),
    );
    target = withParam(`/equipment/${r.equipmentId}`, "ok", `Registered ${r.number}.`);
  } catch (e) {
    target = withParam("/equipment", "error", message(e));
  }
  redirect(target);
}

export async function scheduleAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const equipmentId = text(form, "equipmentId");
  await on(`/equipment/${equipmentId}`, "Schedule updated.", async () => {
    await asUser(user, (c) =>
      updateSchedule(c, {
        equipmentId,
        calibrationMonths: num(form, "calibrationMonths") ?? null,
        maintenanceMonths: num(form, "maintenanceMonths") ?? null,
        calibrationDue: opt(form, "calibrationDue") ?? null,
        maintenanceDue: opt(form, "maintenanceDue") ?? null,
        reason: text(form, "reason"),
      }),
    );
    return null;
  });
}

export async function calibrationAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const equipmentId = text(form, "equipmentId");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      recordCalibration(c, { gates: qms().gates, verifier: verifierFor(user) }, clean({
        equipmentId,
        performedOn: text(form, "performedOn"),
        provider: text(form, "provider"),
        certificateRef: text(form, "certificateRef"),
        asFoundOk: text(form, "asFoundOk") === "yes",
        asLeft: text(form, "asLeft"),
        notes: opt(form, "notes"),
        credentials: credentials(form),
      })),
    );
    if (r.ok) {
      await afterAction();
      target = withParam(`/equipment/${equipmentId}`, "ok", r.assessmentId ? "Calibration signed. Found out of tolerance: the equipment is out of service and QA must assess the impact." : `Calibration signed.${r.nextDue ? ` Next due ${r.nextDue}.` : ""}`);
    } else target = withParam(`/equipment/${equipmentId}`, "error", r.message);
  } catch (e) {
    target = withParam(`/equipment/${equipmentId}`, "error", message(e));
  }
  redirect(target);
}

export async function maintenanceAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const equipmentId = text(form, "equipmentId");
  const kind = text(form, "kind") as "preventive" | "breakdown";
  await on(`/equipment/${equipmentId}`, kind === "breakdown" ? "Breakdown logged; the equipment is out of service." : "Maintenance recorded.", async () => {
    await asUser(user, (c) =>
      recordMaintenance(c, { gates: qms().gates, verifier: verifierFor(user) }, clean({ equipmentId, kind, performedOn: text(form, "performedOn"), description: text(form, "description"), rootCause: opt(form, "rootCause"), productImpact: opt(form, "productImpact") })),
    );
    return null;
  });
}

export async function impactAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const equipmentId = text(form, "equipmentId");
  const assessmentId = opt(form, "assessmentId");
  await on(`/equipment/${equipmentId}`, assessmentId ? "Impact assessment signed." : "Impact assessment opened.", async () => {
    if (!assessmentId) {
      await asUser(user, (c) => openOverdueAssessment(c, { equipmentId }));
      return null;
    }
    const r = await asUser(user, (c) =>
      assessImpact(c, verifierFor(user), clean({ assessmentId, periodFrom: text(form, "periodFrom"), periodTo: text(form, "periodTo"), affected: text(form, "affected"), conclusion: text(form, "conclusion"), ncrRef: opt(form, "ncrRef"), credentials: credentials(form) })),
    );
    return r.ok ? null : r.message;
  });
}

export async function equipmentStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const equipmentId = text(form, "equipmentId");
  const action = text(form, "action") as EquipmentAction;
  await on(`/equipment/${equipmentId}`, { remove: "Taken out of service.", return: "Returned to service.", retire: "Retired." }[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) =>
      actOnEquipment(c, { gates: qms().gates, verifier: verifierFor(user) }, clean({ equipmentId, action, reason: opt(form, "reason"), signature: action === "return" ? { credentials: credentials(form) } : undefined })),
    );
    return r.ok ? null : r.message;
  });
}
