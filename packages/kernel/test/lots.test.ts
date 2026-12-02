import { describe, expect, it } from "vitest";
import { createUser } from "../src/identity/users";
import { getLot, liftLotHold, listLots, lotUsable, placeLotHold, registerLot, setLotStatus } from "../src/lots/lots";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

async function setup() {
  const tenantId = await createTenant(admin);
  const userId = await withTenant(app, { tenantId }, (c) => createUser(c, { email: "qa@x.example", displayName: "QA" }));
  const as = <T,>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, { tenantId, userId }, fn);
  return { tenantId, userId, as };
}

describe('@req("KER-REQ-210") @req("KER-REQ-213") lots', () => {
  it("registers lots in quarantine, unique per tenant, and lists them", async () => {
    const s = await setup();
    const id = await s.as((c) => registerLot(c, { lotNumber: "L2612", item: "Pouch 100x200", kind: "product", quantity: 5000, unit: "pcs", origin: "ops" }));
    await expect(s.as((c) => registerLot(c, { lotNumber: "L2612", item: "x", kind: "product", origin: "ops" }))).rejects.toThrow(/duplicate key/);
    await expect(s.as((c) => registerLot(c, { lotNumber: " ", item: "x", kind: "product", origin: "ops" }))).rejects.toThrow();
    const film = await s.as((c) => registerLot(c, { lotNumber: "F-77", item: "Film", kind: "material", origin: "sup" }));
    expect(await s.as((c) => getLot(c, { lotNumber: "L2612" }))).toMatchObject({ lotId: id, status: "quarantine", quantity: 5000, unit: "pcs", holds: [], history: [] });
    expect(await s.as((c) => getLot(c, { lotId: film }))).toMatchObject({ quantity: null, kind: "material" });
    expect(await s.as((c) => getLot(c, { lotNumber: "nope" }))).toBeNull();
    expect(await s.as((c) => lotUsable(c, { lotNumber: "L2612" }))).toBe(false);
    expect(await s.as((c) => lotUsable(c, { lotNumber: "nope" }))).toBe(false);
    expect((await s.as((c) => listLots(c))).map((l) => l.lotNumber)).toEqual(["F-77", "L2612"]);
    expect((await s.as((c) => listLots(c, { status: "released" })))).toEqual([]);
    const other = await setup();
    expect(await other.as((c) => getLot(c, { lotNumber: "L2612" }))).toBeNull();
    await other.as((c) => registerLot(c, { lotNumber: "L2612", item: "Other tenant", kind: "product", origin: "ops" }));
  });
});

describe('@req("KER-REQ-211") @req("KER-REQ-212") holds and status', () => {
  it("blocks release while on hold, keeps the history and publishes changes", async () => {
    const s = await setup();
    const lotId = await s.as((c) => registerLot(c, { lotNumber: "L1", item: "Pouch", kind: "product", origin: "ops" }));
    const hold = await s.as((c) => placeLotHold(c, { lotId, source: "qev.nc", reference: "RGI-NCR-001", reason: "Seal width out of spec" }));
    await expect(s.as((c) => placeLotHold(c, { lotId, source: "qev.nc", reference: " ", reason: "x" }))).rejects.toThrow(/source, reference and reason/);
    await expect(s.as((c) => placeLotHold(c, { lotId: "00000000-0000-0000-0000-000000000000", source: "x", reference: "x", reason: "x" }))).rejects.toThrow(/unknown lot/);
    await expect(s.as((c) => setLotStatus(c, { lotId, status: "released", reason: "QA release" }))).rejects.toThrow(/on hold/);
    await expect(s.as((c) => setLotStatus(c, { lotId, status: "quarantine", reason: "x" }))).rejects.toThrow(/already quarantine/);
    await expect(s.as((c) => setLotStatus(c, { lotId, status: "rejected", reason: " " }))).rejects.toThrow(/reason/);
    await expect(s.as((c) => liftLotHold(c, { holdId: hold, reason: " " }))).rejects.toThrow(/reason/);
    await s.as((c) => liftLotHold(c, { holdId: hold, reason: "Rework verified" }));
    await expect(s.as((c) => liftLotHold(c, { holdId: hold, reason: "again" }))).rejects.toThrow(/already lifted/);
    await expect(s.as((c) => liftLotHold(c, { holdId: "00000000-0000-0000-0000-000000000000", reason: "x" }))).rejects.toThrow(/unknown hold/);
    await s.as((c) => setLotStatus(c, { lotId, status: "released", reason: "Batch release" }));
    expect(await s.as((c) => lotUsable(c, { lotId }))).toBe(true);
    // A new hold on a released lot makes it unusable without changing its status.
    const second = await s.as((c) => placeLotHold(c, { lotId, source: "cus.complaint", reference: "RGI-CMP-003", reason: "Complaint investigation" }));
    expect(await s.as((c) => lotUsable(c, { lotId }))).toBe(false);
    await s.as((c) => liftLotHold(c, { holdId: second, reason: "Not lot-related" }));
    await s.as((c) => setLotStatus(c, { lotId, status: "rejected", reason: "Customer return failed test" }));
    const l = await s.as((c) => getLot(c, { lotId }));
    expect(l?.history.map((h) => [h.from, h.to, h.changedByName])).toEqual([["quarantine", "released", "QA"], ["released", "rejected", "QA"]]);
    expect(l?.holds.map((h) => [h.source, h.liftReason])).toEqual([["qev.nc", "Rework verified"], ["cus.complaint", "Not lot-related"]]);
    expect((await s.as((c) => listLots(c, { status: "rejected" }))).map((x) => [x.lotNumber, x.activeHolds])).toEqual([["L1", 0]]);
    await expect(admin.query(`UPDATE kernel.lot_status_change SET reason = 'x' WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();
    await expect(admin.query(`UPDATE kernel.lot_hold SET reason = 'x' WHERE id = $1`, [hold])).rejects.toThrow(/lifted hold/);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'kernel.lot.%' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((e) => e.type)).toEqual(["kernel.lot.hold_placed", "kernel.lot.status_changed", "kernel.lot.hold_placed", "kernel.lot.status_changed"]);
    const audit = await admin.query(`SELECT count(*)::int AS n FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'kernel.lot.%'`, [s.tenantId]);
    expect(audit.rows[0].n).toBe(7);
  });
});
