import { appendAuditEvent, createNotifications, hasPermission } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { holdersOf, signedInUser } from "./people";
import { requirePermission } from "./permissions";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const Settings = z.object({
  amberBandPercent: z.number().positive().nullable(),
  escalateAfterRedPeriods: z.number().int().min(1).nullable(),
  escalateToPermission: z.string().min(1).nullable(),
});
export type ObjectiveSettings = z.infer<typeof Settings>;

/**
 * Tenant rules for rating objectives (MGT-REQ-014). Both are optional (brief M-04 features that ISO does not require,
 * Q-035): no amber band means met = green, missed = red; no escalation means nobody is alerted automatically.
 */
export async function configureObjectives(client: pg.ClientBase, input: ObjectiveSettings): Promise<void> {
  await requirePermission(client, "mgt.objective.manage");
  const s = Settings.parse(input);
  if ((s.escalateAfterRedPeriods === null) !== (s.escalateToPermission === null)) throw new Error("escalation needs both a number of periods and a permission");
  await client.query(
    `INSERT INTO mgt.objective_settings (tenant_id, amber_band_percent, escalate_after_red, escalate_to_permission) VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id) DO UPDATE SET amber_band_percent = EXCLUDED.amber_band_percent, escalate_after_red = EXCLUDED.escalate_after_red, escalate_to_permission = EXCLUDED.escalate_to_permission`,
    [s.amberBandPercent, s.escalateAfterRedPeriods, s.escalateToPermission],
  );
  await appendAuditEvent(client, { action: "mgt.objective_settings.configured", recordType: "mgt.objective_settings", recordId: "settings", after: s });
}

async function settings(client: pg.ClientBase): Promise<ObjectiveSettings> {
  const { rows } = await client.query<{ amber: string | null; after: number | null; perm: string | null }>(
    `SELECT amber_band_percent AS amber, escalate_after_red AS after, escalate_to_permission AS perm FROM mgt.objective_settings`,
  );
  const r = rows[0];
  return { amberBandPercent: r?.amber == null ? null : Number(r.amber), escalateAfterRedPeriods: r?.after ?? null, escalateToPermission: r?.perm ?? null };
}

const Fields = z.object({
  ref: z.string().trim().min(1),
  statement: z.string().trim().min(1),
  metric: z.string().trim().min(1),
  unit: z.string().trim().default(""),
  direction: z.enum(["higher", "lower"]),
  target: z.number().finite(),
  ownerUserId: z.uuid(),
  department: z.string().trim().min(1).optional(),
  period: z.enum(["monthly", "quarterly", "half_yearly", "yearly"]),
  startDate: date,
  endDate: date,
});
export type ObjectiveFields = z.input<typeof Fields>;

async function activeUser(client: pg.ClientBase, userId: string): Promise<void> {
  const r = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [userId]);
  if (r.rowCount === 0) throw new Error("the owner must be an active user");
}

/** Defines a measurable quality objective (MGT-REQ-012). Needs mgt.objective.manage. Audited. */
export async function defineObjective(client: pg.ClientBase, input: ObjectiveFields): Promise<string> {
  await requirePermission(client, "mgt.objective.manage");
  const f = Fields.parse(input);
  if (f.endDate < f.startDate) throw new Error("the end date is before the start date");
  await activeUser(client, f.ownerUserId);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.objective (tenant_id, ref, statement, metric, unit, direction, target, owner_user_id, department, period, start_date, end_date)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [f.ref, f.statement, f.metric, f.unit, f.direction, f.target, f.ownerUserId, f.department ?? null, f.period, f.startDate, f.endDate],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "mgt.objective.defined", recordType: "mgt.objective", recordId: id, after: f });
  return id;
}

/** Changes an objective (target, owner, timeline, …) or retires it; needs a reason, audited before/after (MGT-REQ-012). */
export async function updateObjective(client: pg.ClientBase, input: { objectiveId: string; reason: string; active?: boolean } & Omit<ObjectiveFields, "ref">): Promise<void> {
  await requirePermission(client, "mgt.objective.manage");
  if (input.reason.trim() === "") throw new Error("a reason is required");
  const before = await getObjective(client, input.objectiveId);
  const f = Fields.parse({ ...input, ref: before.ref });
  if (f.endDate < f.startDate) throw new Error("the end date is before the start date");
  await activeUser(client, f.ownerUserId);
  const active = input.active ?? before.active;
  await client.query(
    `UPDATE mgt.objective SET statement = $2, metric = $3, unit = $4, direction = $5, target = $6, owner_user_id = $7, department = $8, period = $9,
            start_date = $10, end_date = $11, active = $12 WHERE id = $1`,
    [input.objectiveId, f.statement, f.metric, f.unit, f.direction, f.target, f.ownerUserId, f.department ?? null, f.period, f.startDate, f.endDate, active],
  );
  const { measurements: _m, latest: _l, ...plain } = before;
  await appendAuditEvent(client, { action: "mgt.objective.updated", recordType: "mgt.objective", recordId: input.objectiveId, reason: input.reason.trim(), before: plain, after: { ...f, active } });
}

export type Rating = "green" | "amber" | "red";

/** Rates a value against the target (MGT-REQ-014). */
export function rate(o: { direction: "higher" | "lower"; target: number }, actual: number, amberBandPercent: number | null): Rating {
  const met = o.direction === "higher" ? actual >= o.target : actual <= o.target;
  if (met) return "green";
  if (amberBandPercent === null) return "red";
  const band = (Math.abs(o.target) * amberBandPercent) / 100;
  const near = o.direction === "higher" ? actual >= o.target - band : actual <= o.target + band;
  return near ? "amber" : "red";
}

export interface Measurement {
  periodStart: string;
  actual: number;
  comment: string | null;
  reason: string | null;
  recordedByName: string;
  recordedAt: Date;
  rating: Rating;
  /** False for values replaced by a later correction of the same period. */
  current: boolean;
}

export interface ObjectiveView {
  objectiveId: string;
  ref: string;
  statement: string;
  metric: string;
  unit: string;
  direction: "higher" | "lower";
  target: number;
  ownerUserId: string;
  ownerName: string;
  department: string | null;
  period: "monthly" | "quarterly" | "half_yearly" | "yearly";
  startDate: string;
  endDate: string;
  active: boolean;
  /** Every recorded value, oldest period first; corrections follow the value they replace. */
  measurements: Measurement[];
  latest: Measurement | null;
}

/** One objective with its full measurement history and ratings (MGT-REQ-015). */
export async function getObjective(client: pg.ClientBase, objectiveId: string): Promise<ObjectiveView> {
  const { rows } = await client.query<Omit<ObjectiveView, "measurements" | "latest" | "target"> & { target: string }>(
    `SELECT o.id AS "objectiveId", o.ref, o.statement, o.metric, o.unit, o.direction, o.target, o.owner_user_id AS "ownerUserId", u.display_name AS "ownerName",
            o.department, o.period, to_char(o.start_date, 'YYYY-MM-DD') AS "startDate", to_char(o.end_date, 'YYYY-MM-DD') AS "endDate", o.active
       FROM mgt.objective o JOIN kernel.app_user u ON u.id = o.owner_user_id WHERE o.id = $1`,
    [objectiveId],
  );
  const o = rows[0];
  if (o === undefined) throw new Error(`unknown objective ${objectiveId}`);
  const { amberBandPercent } = await settings(client);
  const values = await client.query<{ periodStart: string; actual: string; comment: string | null; reason: string | null; recordedByName: string; recordedAt: Date; current: boolean }>(
    `SELECT to_char(m.period_start, 'YYYY-MM-DD') AS "periodStart", m.actual, m.comment, m.reason, u.display_name AS "recordedByName", m.recorded_at AS "recordedAt",
            m.recorded_at = max(m.recorded_at) OVER (PARTITION BY m.period_start) AS current
       FROM mgt.measurement m JOIN kernel.app_user u ON u.id = m.recorded_by WHERE m.objective_id = $1 ORDER BY m.period_start, m.recorded_at`,
    [objectiveId],
  );
  const target = Number(o.target);
  const measurements = values.rows.map((m) => ({ ...m, actual: Number(m.actual), rating: rate({ direction: o.direction, target }, Number(m.actual), amberBandPercent) }));
  return { ...o, target, measurements, latest: measurements.filter((m) => m.current).at(-1) ?? null };
}

/**
 * Records the actual value of a period (MGT-REQ-013): the owner or the Management Representative. A second value for
 * the same period is a correction and needs a reason. May notify management after N red periods in a row (MGT-REQ-014).
 */
export async function recordMeasurement(
  client: pg.ClientBase,
  input: { objectiveId: string; periodStart: string; actual: number; comment?: string; reason?: string },
): Promise<Rating> {
  const userId = await signedInUser(client);
  const o = await getObjective(client, input.objectiveId);
  if (o.ownerUserId !== userId && !(await hasPermission(client, userId, "mgt.objective.manage"))) throw new Error("permission denied: only the owner or the Management Representative records values");
  if (!o.active) throw new Error("this objective is retired");
  date.parse(input.periodStart);
  if (input.periodStart < o.startDate || input.periodStart > o.endDate) throw new Error(`the period must fall between ${o.startDate} and ${o.endDate}`);
  if (!Number.isFinite(input.actual)) throw new Error("the value must be a number");
  const correction = o.measurements.some((m) => m.periodStart === input.periodStart);
  const reason = input.reason?.trim() ?? "";
  if (correction && reason === "") throw new Error("this period already has a value: give a reason for the correction");
  await client.query(
    `INSERT INTO mgt.measurement (tenant_id, objective_id, period_start, actual, comment, reason, recorded_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`,
    [o.objectiveId, input.periodStart, input.actual, input.comment?.trim() || null, correction ? reason : null, userId],
  );
  await appendAuditEvent(client, {
    action: correction ? "mgt.measurement.corrected" : "mgt.measurement.recorded",
    recordType: "mgt.objective",
    recordId: o.objectiveId,
    ...(correction ? { reason } : {}),
    after: { periodStart: input.periodStart, actual: input.actual },
  });
  const s = await settings(client);
  const rating = rate(o, input.actual, s.amberBandPercent);
  if (s.escalateAfterRedPeriods !== null && s.escalateToPermission !== null) {
    const after = await getObjective(client, o.objectiveId);
    const recent = after.measurements.filter((m) => m.current).slice(-s.escalateAfterRedPeriods);
    if (recent.length === s.escalateAfterRedPeriods && recent.every((m) => m.rating === "red")) {
      await createNotifications(client, {
        userIds: await holdersOf(client, s.escalateToPermission),
        kind: "mgt.objective_red",
        title: `Quality objective ${o.ref} missed ${s.escalateAfterRedPeriods} period(s) in a row`,
        link: `/objectives/${o.objectiveId}`,
        dedupeKey: `mgt:objective:${o.objectiveId}:red:${input.periodStart}`,
      });
    }
  }
  return rating;
}

export interface ObjectiveSummary {
  objectiveId: string;
  ref: string;
  statement: string;
  metric: string;
  unit: string;
  direction: "higher" | "lower";
  target: number;
  ownerName: string;
  department: string | null;
  period: ObjectiveView["period"];
  latest: { periodStart: string; actual: number; rating: Rating } | null;
  /** Ratings of the last periods, oldest first (at most 6). */
  trend: Rating[];
}

/** The objectives dashboard (MGT-REQ-015): active objectives with their latest value, rating and recent trend. */
export async function objectivesDashboard(client: pg.ClientBase): Promise<ObjectiveSummary[]> {
  const ids = await client.query<{ id: string }>(`SELECT id FROM mgt.objective WHERE active ORDER BY ref`);
  const out: ObjectiveSummary[] = [];
  for (const { id } of ids.rows) {
    const o = await getObjective(client, id);
    const current = o.measurements.filter((m) => m.current);
    out.push({
      objectiveId: o.objectiveId,
      ref: o.ref,
      statement: o.statement,
      metric: o.metric,
      unit: o.unit,
      direction: o.direction,
      target: o.target,
      ownerName: o.ownerName,
      department: o.department,
      period: o.period,
      latest: o.latest === null ? null : { periodStart: o.latest.periodStart, actual: o.latest.actual, rating: o.latest.rating },
      trend: current.slice(-6).map((m) => m.rating),
    });
  }
  return out;
}
