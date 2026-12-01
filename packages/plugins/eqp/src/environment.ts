import { appendAuditEvent, createNotifications, publishEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const key = z.string().regex(/^[a-z][a-z0-9_]*$/, "keys are lower-case words");

/** A monitored area with its classification and entry checklist (EQP-REQ-010, 014). Needs eqp.admin. Upsert, audited. */
export async function defineArea(client: pg.ClientBase, input: { key: string; name: string; classification?: string; checklist?: string[] }): Promise<void> {
  await requirePermission(client, "eqp.admin");
  const k = key.parse(input.key);
  if (input.name.trim() === "") throw new Error("the area needs a name");
  const checklist = (input.checklist ?? []).map((q) => q.trim()).filter(Boolean);
  await client.query(
    `INSERT INTO eqp.area (tenant_id, key, name, classification, checklist) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)
     ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name, classification = EXCLUDED.classification, checklist = EXCLUDED.checklist`,
    [k, input.name.trim(), input.classification?.trim() || null, checklist],
  );
  await appendAuditEvent(client, { action: "eqp.area.defined", recordType: "eqp.area", recordId: k, after: { name: input.name.trim(), classification: input.classification?.trim() || null, checklist } });
}

const Limit = z.number().finite().nullable();
const Parameter = z.object({ key, areaKey: z.string().min(1), name: z.string().trim().min(1), unit: z.string().trim().default(""), alertLow: Limit, alertHigh: Limit, actionLow: Limit, actionHigh: Limit });
export type ParameterInput = z.input<typeof Parameter>;

/** A monitored parameter of an area with optional alert / action limits (EQP-REQ-010; Q-029). Upsert, audited. */
export async function defineParameter(client: pg.ClientBase, input: ParameterInput): Promise<void> {
  await requirePermission(client, "eqp.admin");
  const p = Parameter.parse(input);
  if ((await client.query(`SELECT 1 FROM eqp.area WHERE key = $1`, [p.areaKey])).rowCount === 0) throw new Error(`unknown area ${p.areaKey}`);
  if (p.alertHigh !== null && p.actionHigh !== null && p.alertHigh > p.actionHigh) throw new Error("the high alert limit must not exceed the high action limit");
  if (p.alertLow !== null && p.actionLow !== null && p.alertLow < p.actionLow) throw new Error("the low alert limit must not be below the low action limit");
  await client.query(
    `INSERT INTO eqp.parameter (tenant_id, key, area_key, name, unit, alert_low, alert_high, action_low, action_high) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (tenant_id, key) DO UPDATE SET area_key = EXCLUDED.area_key, name = EXCLUDED.name, unit = EXCLUDED.unit, alert_low = EXCLUDED.alert_low,
       alert_high = EXCLUDED.alert_high, action_low = EXCLUDED.action_low, action_high = EXCLUDED.action_high`,
    [p.key, p.areaKey, p.name, p.unit, p.alertLow, p.alertHigh, p.actionLow, p.actionHigh],
  );
  await appendAuditEvent(client, { action: "eqp.parameter.defined", recordType: "eqp.parameter", recordId: p.key, after: p });
}

export type ReadingRating = "ok" | "alert" | "action";

/** Rates a value against a parameter's limits (EQP-REQ-011): action limits first, then alert limits. */
export function rateReading(p: { alertLow: number | null; alertHigh: number | null; actionLow: number | null; actionHigh: number | null }, value: number): ReadingRating {
  const outside = (low: number | null, high: number | null) => (low !== null && value < low) || (high !== null && value > high);
  if (outside(p.actionLow, p.actionHigh)) return "action";
  if (outside(p.alertLow, p.alertHigh)) return "alert";
  return "ok";
}

interface ParameterRow {
  key: string;
  areaKey: string;
  areaName: string;
  name: string;
  unit: string;
  alertLow: number | null;
  alertHigh: number | null;
  actionLow: number | null;
  actionHigh: number | null;
}

async function parameter(client: pg.ClientBase, parameterKey: string): Promise<ParameterRow> {
  const { rows } = await client.query<{ key: string; areaKey: string; areaName: string; name: string; unit: string; alertLow: string | null; alertHigh: string | null; actionLow: string | null; actionHigh: string | null }>(
    `SELECT p.key, p.area_key AS "areaKey", a.name AS "areaName", p.name, p.unit, p.alert_low AS "alertLow", p.alert_high AS "alertHigh", p.action_low AS "actionLow", p.action_high AS "actionHigh"
       FROM eqp.parameter p JOIN eqp.area a ON a.tenant_id = p.tenant_id AND a.key = p.area_key WHERE p.key = $1`,
    [parameterKey],
  );
  const r = rows[0];
  if (r === undefined) throw new Error(`unknown parameter ${parameterKey}`);
  const n = (v: string | null) => (v === null ? null : Number(v));
  return { ...r, alertLow: n(r.alertLow), alertHigh: n(r.alertHigh), actionLow: n(r.actionLow), actionHigh: n(r.actionHigh) };
}

/**
 * Records a reading (EQP-REQ-011, 012). The operator is the signed-in user. A reading beyond a limit opens an
 * excursion and tells the QA Head; an action-limit excursion publishes eqp.excursion.action. A correction names the
 * corrected reading and a reason. Needs eqp.monitor.
 */
export async function recordReading(
  client: pg.ClientBase,
  input: { parameterKey: string; value: number; takenAt: string; sourceRef?: string; correctsId?: string; reason?: string },
): Promise<{ readingId: string; rating: ReadingRating; excursionId: string | null }> {
  const userId = await requirePermission(client, "eqp.monitor");
  const p = await parameter(client, input.parameterKey);
  if (!Number.isFinite(input.value)) throw new Error("the reading must be a number");
  const takenAt = new Date(input.takenAt);
  if (Number.isNaN(takenAt.getTime())) throw new Error("give the time of the reading");
  if ((input.correctsId === undefined) !== ((input.reason ?? "").trim() === "")) throw new Error("a correction needs the corrected reading and a reason");
  if (input.correctsId !== undefined && (await client.query(`SELECT 1 FROM eqp.reading WHERE id = $1 AND parameter_key = $2`, [input.correctsId, p.key])).rowCount === 0) {
    throw new Error("unknown reading to correct");
  }
  const rating = rateReading(p, input.value);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO eqp.reading (tenant_id, parameter_key, value, taken_at, rating, source_ref, corrects_id, reason, recorded_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [p.key, input.value, takenAt, rating, input.sourceRef?.trim() || null, input.correctsId ?? null, input.correctsId === undefined ? null : (input.reason as string).trim(), userId],
  );
  const readingId = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "eqp.reading.recorded", recordType: "eqp.parameter", recordId: p.key, after: { readingId, value: input.value, takenAt: takenAt.toISOString(), rating, correctsId: input.correctsId ?? null } });
  let excursionId: string | null = null;
  if (rating !== "ok") {
    const e = await client.query<{ id: string }>(`INSERT INTO eqp.excursion (tenant_id, reading_id, level) VALUES (kernel.current_tenant_id(), $1, $2) RETURNING id`, [readingId, rating]);
    excursionId = (e.rows as [{ id: string }])[0].id;
    const heads = await client.query<{ id: string }>(
      `SELECT DISTINCT u.id FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = 'eqp.excursion.disposition' WHERE u.status = 'active'`,
    );
    const what = `${p.areaName} ${p.name} ${input.value}${p.unit ? ` ${p.unit}` : ""}`;
    await createNotifications(client, { userIds: heads.rows.map((h) => h.id), kind: `eqp.excursion_${rating}`, title: `${rating === "action" ? "Action" : "Alert"} limit exceeded: ${what}`, link: `/environment/excursions/${excursionId}`, dedupeKey: `eqp:excursion:${excursionId}` });
    await appendAuditEvent(client, { action: "eqp.excursion.opened", recordType: "eqp.excursion", recordId: excursionId, after: { readingId, level: rating, parameter: p.key, value: input.value } });
    if (rating === "action") {
      await publishEvent(client, { type: "eqp.excursion.action", version: 1, payload: { excursionId, area: p.areaKey, parameter: p.key, value: input.value, takenAt: takenAt.toISOString() } });
    }
  }
  return { readingId, rating, excursionId };
}

export interface ExcursionView {
  excursionId: string;
  level: "alert" | "action";
  areaName: string;
  parameterName: string;
  unit: string;
  value: number;
  takenAt: Date;
  openedAt: Date;
  impact: string | null;
  affectedBatches: string | null;
  actions: string | null;
  ncrRef: string | null;
  disposedByName: string | null;
  disposedAt: Date | null;
}

const EXCURSION_SELECT = `SELECT x.id AS "excursionId", x.level, a.name AS "areaName", p.name AS "parameterName", p.unit, r.value, r.taken_at AS "takenAt", x.opened_at AS "openedAt",
            x.impact, x.affected_batches AS "affectedBatches", x.actions, x.ncr_ref AS "ncrRef", u.display_name AS "disposedByName", x.disposed_at AS "disposedAt"
       FROM eqp.excursion x JOIN eqp.reading r ON r.id = x.reading_id JOIN eqp.parameter p ON p.tenant_id = r.tenant_id AND p.key = r.parameter_key
       JOIN eqp.area a ON a.tenant_id = p.tenant_id AND a.key = p.area_key LEFT JOIN kernel.app_user u ON u.id = x.disposed_by`;

/** One excursion. Throws for an unknown id (also another tenant's). */
export async function getExcursion(client: pg.ClientBase, excursionId: string): Promise<ExcursionView> {
  const x = (await client.query<ExcursionView & { value: string }>(`${EXCURSION_SELECT} WHERE x.id = $1`, [excursionId])).rows[0];
  if (x === undefined) throw new Error(`unknown excursion ${excursionId}`);
  return { ...x, value: Number(x.value) };
}

/** The excursion log, open first then newest (EQP-REQ-015). */
export async function listExcursions(client: pg.ClientBase): Promise<ExcursionView[]> {
  const { rows } = await client.query<ExcursionView & { value: string }>(`${EXCURSION_SELECT} ORDER BY (x.disposed_at IS NULL) DESC, x.opened_at DESC`);
  return rows.map((x) => ({ ...x, value: Number(x.value) }));
}

/** The QA Head signs an excursion disposition: impact, batches by time window, actions, NCR number (EQP-REQ-013). */
export async function disposeExcursion(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { excursionId: string; impact: string; affectedBatches: string; actions: string; ncrRef?: string; credentials: Credentials },
): Promise<{ ok: true } | { ok: false; code: "signature_rejected"; message: string }> {
  const userId = await requirePermission(client, "eqp.excursion.disposition");
  const x = await getExcursion(client, input.excursionId);
  if (x.disposedAt !== null) throw new Error("this excursion is already disposed");
  if (input.impact.trim() === "" || input.affectedBatches.trim() === "" || input.actions.trim() === "") throw new Error("give the impact, the batches affected (or none) and the actions");
  if (x.level === "action" && (input.ncrRef ?? "").trim() === "") throw new Error("an action-limit excursion needs the NCR number");
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Excursion dispositioned",
    recordType: "eqp.excursion",
    recordId: x.excursionId,
    recordVersion: 1,
    content: { area: x.areaName, parameter: x.parameterName, value: x.value, takenAt: x.takenAt.toISOString(), impact: input.impact.trim(), affectedBatches: input.affectedBatches.trim(), actions: input.actions.trim(), ncrRef: input.ncrRef?.trim() || null },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `UPDATE eqp.excursion SET impact = $2, affected_batches = $3, actions = $4, ncr_ref = $5, disposed_by = $6, signature_id = $7, disposed_at = now() WHERE id = $1`,
    [x.excursionId, input.impact.trim(), input.affectedBatches.trim(), input.actions.trim(), input.ncrRef?.trim() || null, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "eqp.excursion.disposed", recordType: "eqp.excursion", recordId: x.excursionId, after: { impact: input.impact.trim(), ncrRef: input.ncrRef?.trim() || null } });
  return { ok: true };
}

/**
 * Records an entry check (EQP-REQ-014): the area's checklist answered for a person; any "no" refuses entry (recorded).
 * Needs eqp.monitor. Append-only.
 */
export async function recordEntryCheck(client: pg.ClientBase, input: { areaKey: string; person: string; answers: Record<string, boolean> }): Promise<{ admitted: boolean }> {
  const userId = await requirePermission(client, "eqp.monitor");
  const area = (await client.query<{ checklist: string[] }>(`SELECT checklist FROM eqp.area WHERE key = $1`, [input.areaKey])).rows[0];
  if (area === undefined) throw new Error(`unknown area ${input.areaKey}`);
  if (input.person.trim() === "") throw new Error("name the person entering");
  const missing = area.checklist.find((q) => typeof input.answers[q] !== "boolean");
  if (missing !== undefined) throw new Error(`answer: ${missing}`);
  const answers = Object.fromEntries(area.checklist.map((q) => [q, input.answers[q] as boolean]));
  const admitted = Object.values(answers).every(Boolean);
  await client.query(`INSERT INTO eqp.entry_check (tenant_id, area_key, person, answers, admitted, recorded_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)`, [
    input.areaKey,
    input.person.trim(),
    JSON.stringify(answers),
    admitted,
    userId,
  ]);
  return { admitted };
}

export interface AreaView {
  key: string;
  name: string;
  classification: string | null;
  checklist: string[];
  parameters: (ParameterRow & { latest: { value: number; takenAt: Date; rating: ReadingRating } | null })[];
  recentEntries: { person: string; admitted: boolean; checkedAt: Date }[];
}

/** Monitored areas with their parameters, latest reading and recent entry checks (EQP-REQ-010, 015). */
export async function listAreas(client: pg.ClientBase): Promise<AreaView[]> {
  const areas = await client.query<{ key: string; name: string; classification: string | null; checklist: string[] }>(`SELECT key, name, classification, checklist FROM eqp.area ORDER BY name`);
  const out: AreaView[] = [];
  for (const a of areas.rows) {
    const keys = (await client.query<{ key: string }>(`SELECT key FROM eqp.parameter WHERE area_key = $1 ORDER BY name`, [a.key])).rows;
    const parameters = [];
    for (const { key: k } of keys) {
      const p = await parameter(client, k);
      const last = (await client.query<{ value: string; takenAt: Date; rating: ReadingRating }>(
        `SELECT value, taken_at AS "takenAt", rating FROM eqp.reading WHERE parameter_key = $1 ORDER BY taken_at DESC, recorded_at DESC LIMIT 1`,
        [k],
      )).rows[0];
      parameters.push({ ...p, latest: last === undefined ? null : { value: Number(last.value), takenAt: last.takenAt, rating: last.rating } });
    }
    const entries = await client.query<{ person: string; admitted: boolean; checkedAt: Date }>(
      `SELECT person, admitted, checked_at AS "checkedAt" FROM eqp.entry_check WHERE area_key = $1 ORDER BY checked_at DESC LIMIT 10`,
      [a.key],
    );
    out.push({ ...a, parameters, recentEntries: entries.rows });
  }
  return out;
}

/**
 * Trend of one parameter over a period (EQP-REQ-015): readings oldest first (a corrected reading is flagged), with the
 * parameter's limits, for charts and periodic review.
 */
export async function parameterTrend(client: pg.ClientBase, input: { parameterKey: string; from: string; to: string }): Promise<{ parameter: ParameterRow; readings: { readingId: string; value: number; takenAt: Date; rating: ReadingRating; corrected: boolean; sourceRef: string | null }[] }> {
  const p = await parameter(client, input.parameterKey);
  const { rows } = await client.query<{ readingId: string; value: string; takenAt: Date; rating: ReadingRating; corrected: boolean; sourceRef: string | null }>(
    `SELECT r.id AS "readingId", r.value, r.taken_at AS "takenAt", r.rating, EXISTS (SELECT 1 FROM eqp.reading c WHERE c.corrects_id = r.id) AS corrected, r.source_ref AS "sourceRef"
       FROM eqp.reading r WHERE r.parameter_key = $1 AND r.taken_at >= $2::date AND r.taken_at < $3::date + 1 ORDER BY r.taken_at, r.recorded_at`,
    [p.key, input.from, input.to],
  );
  return { parameter: p, readings: rows.map((r) => ({ ...r, value: Number(r.value) })) };
}
