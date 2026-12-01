import { describe, expect, it } from "vitest";
import { defineArea, defineParameter, disposeExcursion, getExcursion, listAreas, listExcursions, parameterTrend, rateReading, recordEntryCheck, recordReading } from "../src/environment";
import { adminPool, appPool, as, secret, setupTenant, verifier, type EqpSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

async function setup() {
  const s = await setupTenant(app, admin);
  await as(app, s, s.admin, async (c) => {
    await defineArea(c, { key: "cleanroom", name: "Cleanroom 1", classification: "ISO 7", checklist: ["Gowned per SOP", "No illness symptoms"] });
    await defineParameter(c, { key: "temp", areaKey: "cleanroom", name: "Temperature", unit: "°C", alertLow: 18, alertHigh: 24, actionLow: 16, actionHigh: 26 });
    await defineParameter(c, { key: "dp", areaKey: "cleanroom", name: "Differential pressure", unit: "Pa", alertLow: 12, alertHigh: null, actionLow: 10, actionHigh: null });
  });
  return s;
}
const read = (s: EqpSetup, parameterKey: string, value: number, extra: Record<string, string> = {}) =>
  as(app, s, s.monitor, (c) => recordReading(c, { parameterKey, value, takenAt: "2026-12-01T09:00:00Z", ...extra }));

describe('@req("EQP-REQ-010") @req("EQP-REQ-011") @req("EQP-REQ-012") areas, limits and readings', () => {
  it("defines areas and limits, rates readings, opens excursions and corrects readings", async () => {
    const s = await setup();
    await expect(as(app, s, s.admin, (c) => defineArea(c, { key: "x", name: " " }))).rejects.toThrow(/name/);
    await expect(as(app, s, s.monitor, (c) => defineArea(c, { key: "x", name: "X" }))).rejects.toThrow(/eqp.admin/);
    await expect(as(app, s, s.admin, (c) => defineParameter(c, { key: "x", areaKey: "ghost", name: "X", alertLow: null, alertHigh: null, actionLow: null, actionHigh: null }))).rejects.toThrow(/unknown area/);
    await expect(as(app, s, s.admin, (c) => defineParameter(c, { key: "x", areaKey: "cleanroom", name: "X", alertLow: null, alertHigh: 30, actionLow: null, actionHigh: 26 }))).rejects.toThrow(/high alert/);
    await expect(as(app, s, s.admin, (c) => defineParameter(c, { key: "x", areaKey: "cleanroom", name: "X", alertLow: 5, alertHigh: null, actionLow: 8, actionHigh: null }))).rejects.toThrow(/low alert/);
    expect(rateReading({ alertLow: null, alertHigh: null, actionLow: null, actionHigh: null }, 99)).toBe("ok");
    expect(await read(s, "temp", 21)).toMatchObject({ rating: "ok", excursionId: null });
    const alert = await read(s, "temp", 25);
    expect(alert).toMatchObject({ rating: "alert" });
    const action = await read(s, "dp", 8, { sourceRef: "Logger DL-3" });
    expect(action).toMatchObject({ rating: "action" });
    expect(await read(s, "dp", 11)).toMatchObject({ rating: "alert" });
    expect(await read(s, "temp", 15)).toMatchObject({ rating: "action" });
    const notes = await admin.query(`SELECT kind, user_id FROM kernel.notification WHERE tenant_id = $1 AND kind LIKE 'eqp.excursion_%' ORDER BY created_at`, [s.tenantId]);
    expect(notes.rows.map((n) => n.kind)).toEqual(["eqp.excursion_alert", "eqp.excursion_action", "eqp.excursion_alert", "eqp.excursion_action"]);
    expect(new Set(notes.rows.map((n) => n.user_id))).toEqual(new Set([s.qa]));
    const events = await admin.query(`SELECT count(*)::int AS n FROM kernel.outbox WHERE tenant_id = $1 AND type = 'eqp.excursion.action'`, [s.tenantId]);
    expect(events.rows[0].n).toBe(2);
    // Corrections: name the corrected reading and a reason; the original stays.
    await expect(read(s, "temp", 22, { correctsId: alert.readingId })).rejects.toThrow(/correction needs/);
    await expect(read(s, "temp", 22, { reason: "typo" })).rejects.toThrow(/correction needs/);
    await expect(read(s, "temp", 22, { correctsId: action.readingId, reason: "x" })).rejects.toThrow(/unknown reading/);
    await read(s, "temp", 22.5, { correctsId: alert.readingId, reason: "Typed 25 instead of 22.5" });
    const trend = await as(app, s, s.outsider, (c) => parameterTrend(c, { parameterKey: "temp", from: "2026-12-01", to: "2026-12-01" }));
    expect(trend.readings.map((r) => [r.value, r.rating, r.corrected])).toEqual([[21, "ok", false], [25, "alert", true], [15, "action", false], [22.5, "ok", false]]);
    expect(trend.parameter).toMatchObject({ alertHigh: 24, actionHigh: 26, unit: "°C" });
    await expect(read(s, "ghost", 1)).rejects.toThrow(/unknown parameter/);
    await expect(read(s, "temp", Number.NaN)).rejects.toThrow(/number/);
    await expect(as(app, s, s.monitor, (c) => recordReading(c, { parameterKey: "temp", value: 1, takenAt: "yesterday" }))).rejects.toThrow(/time/);
    await expect(as(app, s, s.outsider, (c) => recordReading(c, { parameterKey: "temp", value: 1, takenAt: "2026-12-01T09:00:00Z" }))).rejects.toThrow(/eqp.monitor/);
    await expect(as(app, s, undefined, (c) => recordReading(c, { parameterKey: "temp", value: 1, takenAt: "2026-12-01T09:00:00Z" }))).rejects.toThrow(/no signed-in user/);
    await expect(admin.query(`UPDATE eqp.reading SET value = 1 WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();
  });
});

describe('@req("EQP-REQ-013") @req("EQP-REQ-014") @req("EQP-REQ-015") dispositions, entry checks, overview', () => {
  it("disposes excursions with a signature, checks entries and lists areas and excursions", async () => {
    const s = await setup();
    const alert = (await read(s, "temp", 25)).excursionId as string;
    const action = (await read(s, "dp", 8)).excursionId as string;
    const dispose = (excursionId: string, extra: Record<string, unknown> = {}) =>
      as(app, s, s.qa, (c) => disposeExcursion(c, verifier, { excursionId, impact: "No product exposed: line idle", affectedBatches: "None", actions: "AHU filter checked", credentials: secret, ...extra }));
    await expect(dispose(alert, { impact: " " })).rejects.toThrow(/impact/);
    await expect(dispose(action)).rejects.toThrow(/NCR number/);
    expect(await dispose(alert, { credentials: { password: "bad" } })).toMatchObject({ ok: false });
    expect(await dispose(alert)).toEqual({ ok: true });
    await expect(dispose(alert)).rejects.toThrow(/already disposed/);
    expect(await dispose(action, { affectedBatches: "L2612 (09:00–11:00 window)", ncrRef: "RGI-NCR-020" })).toEqual({ ok: true });
    await expect(as(app, s, s.monitor, (c) => disposeExcursion(c, verifier, { excursionId: alert, impact: "x", affectedBatches: "x", actions: "x", credentials: secret }))).rejects.toThrow(/eqp.excursion.disposition/);
    await expect(admin.query(`UPDATE eqp.excursion SET impact = 'x' WHERE id = $1`, [action])).rejects.toThrow(/disposed excursion/);
    expect(await as(app, s, s.outsider, (c) => getExcursion(c, action))).toMatchObject({ level: "action", ncrRef: "RGI-NCR-020", disposedByName: "qa", value: 8, areaName: "Cleanroom 1" });
    await expect(as(app, s, s.outsider, (c) => getExcursion(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown excursion/);
    const open = (await read(s, "temp", 30)).excursionId as string;
    expect((await as(app, s, s.outsider, (c) => listExcursions(c))).map((x) => x.excursionId)).toEqual([open, action, alert]);
    // Entry checks.
    await expect(as(app, s, s.monitor, (c) => recordEntryCheck(c, { areaKey: "cleanroom", person: "Ravi", answers: { "Gowned per SOP": true } }))).rejects.toThrow(/answer: No illness symptoms/);
    await expect(as(app, s, s.monitor, (c) => recordEntryCheck(c, { areaKey: "cleanroom", person: " ", answers: {} }))).rejects.toThrow(/name the person/);
    await expect(as(app, s, s.monitor, (c) => recordEntryCheck(c, { areaKey: "ghost", person: "x", answers: {} }))).rejects.toThrow(/unknown area/);
    expect(await as(app, s, s.monitor, (c) => recordEntryCheck(c, { areaKey: "cleanroom", person: "Ravi", answers: { "Gowned per SOP": true, "No illness symptoms": true } }))).toEqual({ admitted: true });
    expect(await as(app, s, s.monitor, (c) => recordEntryCheck(c, { areaKey: "cleanroom", person: "Visitor", answers: { "Gowned per SOP": true, "No illness symptoms": false } }))).toEqual({ admitted: false });
    await as(app, s, s.admin, (c) => defineArea(c, { key: "store", name: "Store" }));
    await as(app, s, s.admin, (c) => defineParameter(c, { key: "particles", areaKey: "cleanroom", name: "Particles ≥0.5 µm", alertLow: null, alertHigh: 300000, actionLow: null, actionHigh: 352000 }));
    await as(app, s, s.admin, (c) => defineParameter(c, { key: "rh", areaKey: "cleanroom", name: "Relative humidity", unit: "%", alertLow: null, alertHigh: 60, actionLow: null, actionHigh: 65 }));
    expect(await read(s, "particles", 320000)).toMatchObject({ rating: "alert" });
    const unitless = await admin.query(`SELECT title FROM kernel.notification WHERE tenant_id = $1 AND title LIKE '%Particles%'`, [s.tenantId]);
    expect(unitless.rows[0].title).toBe("Alert limit exceeded: Cleanroom 1 Particles ≥0.5 µm 320000");
    const areas = await as(app, s, s.outsider, (c) => listAreas(c));
    expect(areas.map((a) => [a.name, a.classification, a.parameters.length])).toEqual([["Cleanroom 1", "ISO 7", 4], ["Store", null, 0]]);
    expect(areas[0]?.parameters.find((p) => p.key === "rh")?.latest).toBeNull();
    expect(areas[0]?.parameters.find((p) => p.key === "temp")?.latest).toMatchObject({ value: 30, rating: "action" });
    expect(areas[0]?.parameters.find((p) => p.key === "dp")?.latest).toMatchObject({ value: 8 });
    expect(areas[0]?.recentEntries.map((e) => [e.person, e.admitted])).toEqual([["Visitor", false], ["Ravi", true]]);
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listAreas(c))).toEqual([]);
    expect(await as(app, other, other.outsider, (c) => listExcursions(c))).toEqual([]);
  });
});
