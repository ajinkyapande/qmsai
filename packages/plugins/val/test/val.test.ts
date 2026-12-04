import { describe, expect, it } from "vitest";
import { valManifest, VAL_ITEM_WORKFLOW } from "../src/index";
import {
  approveValidation,
  changeSoftwareVersion,
  getItem,
  installVal,
  itemHistory,
  listItems,
  recordStage,
  registerItem,
  retireItem,
  triggerRevalidation,
  validationStatus,
  type ItemFields,
  type Stage,
} from "../src/validation";
import { adminPool, appPool, as, secret, setupTenant, verifier, type ValSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const deps = (s: ValSetup) => ({ gates: s.gates, verifier });
const sealing = (s: ValSetup, extra: Partial<ItemFields> = {}): ItemFields => ({
  kind: "special_process",
  name: "Pouch heat sealing, line 2",
  description: "Heat sealing of paper / film pouches (ISO 11607-2)",
  ownerUserId: s.engineer,
  equipment: ["RGI-EQ-004"],
  parameters: [{ name: "Seal temperature", range: "165–175 °C" }, { name: "Dwell time", range: "1.0–1.5 s" }],
  intervalMonths: 12,
  ...extra,
});
const stage = (s: ValSetup, itemId: string, st: Stage, passed = true, extra: Record<string, unknown> = {}) =>
  as(app, s, s.engineer, (c) => recordStage(c, deps(s), { itemId, stage: st, protocolRef: `VP-${st}-01`, reportRef: `VR-${st}-01`, performedOn: "2026-11-20", passed, summary: `${st} done`, credentials: secret, ...extra }));
const approve = (s: ValSetup, itemId: string, password = "secret") => as(app, s, s.qa, (c) => approveValidation(c, deps(s), { itemId, credentials: { password } }));

describe('@req("VAL-REQ-001") @req("VAL-REQ-002") register', () => {
  it("installs and registers processes and software with their details", async () => {
    const bare = await setupTenant(app, admin, { install: false });
    await expect(as(app, bare, bare.admin, (c) => installVal(c, { scheme: "nope", reminderDays: [30] }))).rejects.toThrow(/unknown numbering scheme/);
    await expect(as(app, bare, bare.admin, (c) => installVal(c, { scheme: "vp", reminderDays: [] }))).rejects.toThrow(/reminder day/);
    await expect(as(app, bare, bare.engineer, (c) => registerItem(c, sealing(bare)))).rejects.toThrow(/not installed/);
    expect(valManifest.workflows).toEqual([VAL_ITEM_WORKFLOW.key]);
    const s = await setupTenant(app, admin);
    const p = await as(app, s, s.engineer, (c) => registerItem(c, sealing(s)));
    expect(p.number).toBe("VP-001");
    await expect(as(app, s, s.engineer, (c) => registerItem(c, { kind: "software", name: "Label software", description: "x", ownerUserId: s.engineer }))).rejects.toThrow(/version, intended use and risk class/);
    await expect(as(app, s, s.engineer, (c) => registerItem(c, sealing(s, { ownerUserId: "00000000-0000-0000-0000-000000000000" })))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.qa, (c) => registerItem(c, sealing(s)))).rejects.toThrow(/val.manage/);
    await expect(as(app, s, undefined, (c) => registerItem(c, sealing(s)))).rejects.toThrow(/no signed-in user/);
    const sw = await as(app, s, s.engineer, (c) => registerItem(c, { kind: "software", name: "Seal tester firmware", description: "Data from the seal strength tester", ownerUserId: s.engineer, softwareVersion: "2.1", supplier: "Acme", intendedUse: "measurement", riskClass: "medium" }));
    const item = await as(app, s, s.outsider, (c) => getItem(c, p.itemId));
    expect(item).toMatchObject({ status: "not_validated", cycle: 1, equipment: ["RGI-EQ-004"], missingStages: ["iq", "oq", "pq"] });
    expect(item.parameters).toHaveLength(2);
    expect((await as(app, s, s.outsider, (c) => getItem(c, sw.itemId))).missingStages).toEqual(["risk_assessment", "software_test"]);
    // Stage names are written in plain words (IQ, OQ and PQ are the only abbreviations).
    expect(await approve(s, sw.itemId)).toMatchObject({ ok: false, message: "stages without a passing record: risk assessment, software test" });
    expect((await as(app, s, s.outsider, (c) => listItems(c, { kind: "software" }))).map((i) => i.number)).toEqual([sw.number]);
    await expect(as(app, s, s.outsider, (c) => getItem(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown validated item/);
  });
});

describe('@req("VAL-REQ-003") @req("VAL-REQ-004") @req("VAL-REQ-006") @req("VAL-REQ-007") stages, approval and status', () => {
  it("needs signed passing stages before QA approval, then schedules revalidation", async () => {
    const s = await setupTenant(app, admin);
    const { itemId } = await as(app, s, s.engineer, (c) => registerItem(c, sealing(s)));
    expect(await approve(s, itemId)).toMatchObject({ ok: false, message: "stages without a passing record: IQ, OQ, PQ" });
    await expect(stage(s, itemId, "software_test")).rejects.toThrow(/does not apply/);
    await expect(stage(s, itemId, "iq", true, { summary: " " })).rejects.toThrow(/summary/);
    expect(await stage(s, itemId, "iq", true, { credentials: { password: "bad" } })).toMatchObject({ ok: false });
    await stage(s, itemId, "iq");
    await stage(s, itemId, "oq");
    await stage(s, itemId, "pq", false);
    expect(await approve(s, itemId)).toMatchObject({ ok: false, message: "stages without a passing record: PQ" });
    await stage(s, itemId, "pq", true, { reportRef: "VR-pq-02", summary: "Repeated after seal bar replacement: pass" });
    expect(await approve(s, itemId, "bad")).toMatchObject({ ok: false });
    await expect(as(app, s, s.engineer, (c) => approveValidation(c, deps(s), { itemId, credentials: secret }))).resolves.toMatchObject({ ok: false, code: "permission_denied" });
    const ok = await approve(s, itemId);
    expect(ok).toMatchObject({ ok: true });
    const due = (ok as { revalidationDue: string }).revalidationDue;
    expect(due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await as(app, s, s.outsider, (c) => validationStatus(c, { itemId }))).toBe("validated");
    expect(await as(app, s, s.outsider, (c) => validationStatus(c, { itemId, on: "2999-01-01" }))).toBe("revalidation_due");
    await expect(stage(s, itemId, "iq")).rejects.toThrow(/trigger revalidation first/);
    const reminders = await admin.query(`SELECT status, reminder_days FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'val.revalidation_due'`, [s.tenantId]);
    expect(reminders.rows).toEqual([{ status: "open", reminder_days: [60, 30, 0] }]);
    const item = await as(app, s, s.outsider, (c) => getItem(c, itemId));
    expect(item.stages.map((x) => [x.stage, x.passed])).toEqual([["iq", true], ["oq", true], ["pq", false], ["pq", true]]);
    expect(item.missingStages).toEqual([]);
    await expect(admin.query(`UPDATE val.stage SET passed = true WHERE item_id = $1`, [itemId])).rejects.toThrow();
    const sigs = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND meaning LIKE 'Valid%' ORDER BY signed_at`, [s.tenantId]);
    expect(sigs.rows.map((r) => r.meaning)).toEqual(["Validation stage recorded — IQ", "Validation stage recorded — OQ", "Validation stage recorded — PQ", "Validation stage recorded — PQ", "Validation approved"]);
    // No interval: no revalidation date.
    const noInterval = await as(app, s, s.engineer, (c) => registerItem(c, { ...sealing(s, { name: "Lamination" }), intervalMonths: undefined } as ItemFields));
    for (const st of ["iq", "oq", "pq"] as const) await stage(s, noInterval.itemId, st);
    expect(await approve(s, noInterval.itemId)).toEqual({ ok: true, revalidationDue: null });
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "val.item.approve", { itemId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("fail");
  });
});

describe('@req("VAL-REQ-005") @req("VAL-REQ-006") @req("VAL-REQ-008") revalidation, software changes, register and history', () => {
  it("starts a new cycle on change or version update, flags the register, retires and keeps history", async () => {
    const s = await setupTenant(app, admin);
    const sw = await as(app, s, s.engineer, (c) => registerItem(c, { kind: "software", name: "Label printing software", description: "Prints lot and expiry on labels", ownerUserId: s.engineer, softwareVersion: "5.0", intendedUse: "production", riskClass: "high", intervalMonths: 24 }));
    await stage(s, sw.itemId, "risk_assessment");
    await stage(s, sw.itemId, "software_test");
    await approve(s, sw.itemId);
    await expect(as(app, s, s.engineer, (c) => changeSoftwareVersion(c, deps(s), { itemId: sw.itemId, version: "5.0", reason: "x" }))).rejects.toThrow(/new version/);
    await expect(as(app, s, s.engineer, (c) => changeSoftwareVersion(c, deps(s), { itemId: sw.itemId, version: "5.1", reason: " " }))).rejects.toThrow(/reason/);
    expect(await as(app, s, s.engineer, (c) => changeSoftwareVersion(c, deps(s), { itemId: sw.itemId, version: "5.1", reason: "Vendor security patch" }))).toEqual({ revalidationTriggered: true });
    let item = await as(app, s, s.outsider, (c) => getItem(c, sw.itemId));
    expect(item).toMatchObject({ status: "revalidation_required", cycle: 2, softwareVersion: "5.1", missingStages: ["risk_assessment", "software_test"] });
    expect(await as(app, s, s.outsider, (c) => validationStatus(c, { itemId: sw.itemId }))).toBe("revalidation_required");
    // While not validated, a version change does not trigger anything more.
    expect(await as(app, s, s.engineer, (c) => changeSoftwareVersion(c, deps(s), { itemId: sw.itemId, version: "5.2", reason: "Hotfix" }))).toEqual({ revalidationTriggered: false });
    await stage(s, sw.itemId, "risk_assessment");
    await stage(s, sw.itemId, "software_test");
    expect(await approve(s, sw.itemId)).toMatchObject({ ok: true });
    item = await as(app, s, s.outsider, (c) => getItem(c, sw.itemId));
    expect(item.stages.filter((x) => x.cycle === 2)).toHaveLength(2);
    // A process change.
    const p = await as(app, s, s.engineer, (c) => registerItem(c, sealing(s)));
    expect(await as(app, s, s.engineer, (c) => triggerRevalidation(c, deps(s), { itemId: p.itemId, reason: "x" }))).toMatchObject({ ok: false, code: "not_allowed" });
    await expect(as(app, s, s.engineer, (c) => changeSoftwareVersion(c, deps(s), { itemId: p.itemId, version: "1", reason: "x" }))).rejects.toThrow(/only software/);
    for (const st of ["iq", "oq", "pq"] as const) await stage(s, p.itemId, st);
    await approve(s, p.itemId);
    expect(await as(app, s, s.engineer, (c) => triggerRevalidation(c, deps(s), { itemId: p.itemId, reason: "" }))).toMatchObject({ ok: false, code: "reason_required" });
    expect(await as(app, s, s.engineer, (c) => triggerRevalidation(c, deps(s), { itemId: p.itemId, reason: "New sealing jaws fitted" }))).toEqual({ ok: true, cycle: 2 });
    // Register flags: one validated item made overdue directly.
    await admin.query(`UPDATE val.item SET revalidation_due = '2020-01-01' WHERE id = $1`, [sw.itemId]);
    const soon = await as(app, s, s.engineer, (c) => registerItem(c, sealing(s, { name: "Reel sealing" })));
    for (const st of ["iq", "oq", "pq"] as const) await stage(s, soon.itemId, st);
    await approve(s, soon.itemId);
    await admin.query(`UPDATE val.item SET revalidation_due = current_date + 10 WHERE id = $1`, [soon.itemId]);
    const fresh = await as(app, s, s.engineer, (c) => registerItem(c, sealing(s, { name: "Printing" })));
    const longOk = await as(app, s, s.engineer, (c) => registerItem(c, sealing(s, { name: "Embossing" })));
    for (const st of ["iq", "oq", "pq"] as const) await stage(s, longOk.itemId, st);
    await approve(s, longOk.itemId);
    const flags = Object.fromEntries((await as(app, s, s.outsider, (c) => listItems(c))).map((i) => [i.itemId, i.flag]));
    expect([flags[sw.itemId], flags[p.itemId], flags[soon.itemId], flags[fresh.itemId], flags[longOk.itemId]]).toEqual(["overdue", "revalidation_required", "due_soon", "not_validated", "validated"]);
    // Retire.
    expect(await as(app, s, s.engineer, (c) => retireItem(c, deps(s), { itemId: fresh.itemId, reason: "" }))).toMatchObject({ ok: false });
    expect(await as(app, s, s.engineer, (c) => retireItem(c, deps(s), { itemId: fresh.itemId, reason: "Process discontinued" }))).toEqual({ ok: true });
    expect(await as(app, s, s.outsider, (c) => validationStatus(c, { itemId: fresh.itemId }))).toBe("retired");
    await expect(stage(s, fresh.itemId, "iq")).rejects.toThrow(/retired item/);
    await expect(admin.query(`UPDATE val.item SET name = 'x' WHERE id = $1`, [fresh.itemId])).rejects.toThrow(/retired item/);
    const history = await as(app, s, s.outsider, (c) => itemHistory(c, sw.itemId));
    expect(history.map((h) => h.action)).toEqual(expect.arrayContaining(["val.item.registered", "val.stage.recorded", "val.software.version_changed"]));
    const events = await admin.query(`SELECT count(*)::int AS n FROM kernel.outbox WHERE tenant_id = $1 AND type = 'val.item.status_changed'`, [s.tenantId]);
    expect(events.rows[0].n).toBeGreaterThan(5);
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listItems(c))).toEqual([]);
    await expect(as(app, other, other.outsider, (c) => getItem(c, sw.itemId))).rejects.toThrow(/unknown validated item/);
  });
});
