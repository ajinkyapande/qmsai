import { getLot, placeLotHold, liftLotHold } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { opsManifest, OPS_BATCH_WORKFLOW } from "../src/index";
import {
  completeBatch,
  consignees,
  decideBatch,
  defineProduct,
  defineRoute,
  getBatch,
  installOps,
  listBatches,
  openBatch,
  recordDispatch,
  recordMaterial,
  recordStep,
  resolveDeviation,
  traceMaterialForward,
  type StepCheck,
} from "../src/ops";
import { adminPool, appPool, as, secret, setupTenant, verifier, type OpsSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const deps = (s: OpsSetup) => ({ gates: s.gates, verifier });
/** Like the app: refuses equipment "EQ-BAD" (not calibrated). */
const equipmentCheck: StepCheck = async (_c, { equipment }) => (equipment.includes("EQ-BAD") ? ["EQ-BAD: calibration overdue"] : []);
const step = (s: OpsSetup, batchId: string, stepKey: string, values: Record<string, number>, extra: { equipment?: string[]; password?: string } = {}) =>
  as(app, s, s.operator, (c) => recordStep(c, { verifier, checks: [equipmentCheck] }, { batchId, stepKey, values, equipment: extra.equipment ?? [], notes: "ok", credentials: { password: extra.password ?? "secret" } }));

describe('@req("OPS-REQ-001") @req("OPS-REQ-002") products, routes and batches', () => {
  it("defines versioned routes and opens batches as quarantined lots", async () => {
    const bare = await setupTenant(app, admin, { install: false });
    await expect(as(app, bare, bare.admin, (c) => installOps(c, { scheme: "nope" }))).rejects.toThrow(/unknown numbering scheme/);
    await expect(as(app, bare, bare.planner, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 1, unit: "pcs" }))).rejects.toThrow(/not installed/);
    expect(opsManifest.workflows).toEqual([OPS_BATCH_WORKFLOW.key]);
    const s = await setupTenant(app, admin);
    await expect(as(app, s, s.admin, (c) => defineProduct(c, { code: "bad code", name: "x" }))).rejects.toThrow(/upper-case/);
    await expect(as(app, s, s.admin, (c) => defineProduct(c, { code: "REEL", name: " " }))).rejects.toThrow(/name/);
    await as(app, s, s.admin, (c) => defineProduct(c, { code: "REEL", name: "Sterilization reel" }));
    await expect(as(app, s, s.planner, (c) => openBatch(c, { productCode: "REEL", plannedQuantity: 1, unit: "rolls" }))).rejects.toThrow(/no route/);
    await expect(as(app, s, s.admin, (c) => defineRoute(c, { productCode: "REEL", steps: [] }))).rejects.toThrow(/at least one step/);
    await expect(as(app, s, s.admin, (c) => defineRoute(c, { productCode: "REEL", steps: [{ key: "a", name: "A", kind: "operation" }, { key: "a", name: "B", kind: "operation" }] }))).rejects.toThrow(/unique/);
    await expect(as(app, s, s.admin, (c) => defineRoute(c, { productCode: "REEL", steps: [{ key: "a", name: "A", kind: "operation", parameters: [{ name: "T", min: 9, max: 1 }] }] }))).rejects.toThrow(/minimum is above/);
    await expect(as(app, s, s.admin, (c) => defineRoute(c, { productCode: "GHOST", steps: [{ key: "a", name: "A", kind: "operation" }] }))).rejects.toThrow(/unknown product/);
    expect(await as(app, s, s.admin, (c) => defineRoute(c, { productCode: "POUCH", steps: [{ key: "sealing", name: "Sealing v2", kind: "operation" }] }))).toBe(2);
    await expect(as(app, s, s.planner, (c) => openBatch(c, { productCode: "GHOST", plannedQuantity: 1, unit: "pcs" }))).rejects.toThrow(/unknown product/);
    await expect(as(app, s, s.planner, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 0, unit: "pcs" }))).rejects.toThrow(/planned quantity/);
    await expect(as(app, s, s.operator, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 1, unit: "pcs" }))).rejects.toThrow(/ops.batch.open/);
    await expect(as(app, s, undefined, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 1, unit: "pcs" }))).rejects.toThrow(/no signed-in user/);
    const b = await as(app, s, s.planner, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 5000, unit: "pcs" }));
    expect(b.number).toBe("L0001");
    const view = await as(app, s, s.outsider, (c) => getBatch(c, b.batchId));
    expect(view).toMatchObject({ routeVersion: 2, status: "in_progress", plannedQuantity: 5000, nextStep: { key: "sealing" } });
    expect(await as(app, s, s.outsider, (c) => getLot(c, { lotNumber: "L0001" }))).toMatchObject({ status: "quarantine", origin: "ops", kind: "product" });
    await expect(as(app, s, s.outsider, (c) => getBatch(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown batch/);
  });
});

describe('@req("OPS-REQ-003") @req("OPS-REQ-004") @req("OPS-REQ-005") @req("OPS-REQ-006") @req("OPS-REQ-007") @req("OPS-REQ-008") @req("OPS-REQ-009") batch record to dispatch', () => {
  it("enforces the sequence and checks, flags deviations, releases with a signature and traces the lot", async () => {
    const s = await setupTenant(app, admin);
    const { batchId, number } = await as(app, s, s.planner, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 5000, unit: "pcs" }));
    expect(await step(s, batchId, "seal_check", { "Seal strength": 2 })).toMatchObject({ ok: false, message: /next is "Sealing"/ });
    expect(await step(s, batchId, "sealing", {})).toMatchObject({ ok: false, message: /value for Temperature/ });
    expect(await step(s, batchId, "sealing", { Temperature: 170 })).toMatchObject({ ok: false, message: /name the equipment/ });
    expect(await step(s, batchId, "sealing", { Temperature: 170 }, { equipment: ["EQ-BAD"] })).toMatchObject({ ok: false, message: "EQ-BAD: calibration overdue" });
    expect(await step(s, batchId, "sealing", { Temperature: 170 }, { equipment: ["RGI-EQ-004"], password: "bad" })).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await step(s, batchId, "sealing", { Temperature: 178 }, { equipment: ["RGI-EQ-004"] })).toEqual({ ok: true, deviations: 1 });
    const notes = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'ops.deviation'`, [s.tenantId]);
    expect(notes.rows.map((n) => n.user_id)).toEqual([s.qa]);
    expect(await as(app, s, s.operator, (c) => completeBatch(c, deps(s), { batchId, producedQuantity: 4900, rejectedQuantity: 100 }))).toMatchObject({ ok: false, message: /Seal strength check/ });
    expect(await step(s, batchId, "seal_check", { "Seal strength": 2.1 })).toEqual({ ok: true, deviations: 0 });
    await expect(step(s, batchId, "seal_check", { "Seal strength": 2 })).rejects.toThrow(/every step is recorded/);
    await as(app, s, s.operator, (c) => recordMaterial(c, { batchId, materialLot: "F-77", item: "Medical film", quantity: 120, unit: "kg" }));
    await as(app, s, s.operator, (c) => recordMaterial(c, { batchId, materialLot: "P-12", item: "Medical paper", quantity: 80, unit: "kg" }));
    await expect(as(app, s, s.operator, (c) => recordMaterial(c, { batchId, materialLot: " ", item: "x", quantity: 1, unit: "kg" }))).rejects.toThrow(/material lot/);
    expect(await as(app, s, s.operator, (c) => completeBatch(c, deps(s), { batchId, producedQuantity: -1, rejectedQuantity: 0 }))).toMatchObject({ ok: false, message: /quantities/ });
    expect(await as(app, s, s.qa, (c) => completeBatch(c, deps(s), { batchId, producedQuantity: 4900, rejectedQuantity: 100 }))).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await as(app, s, s.operator, (c) => completeBatch(c, deps(s), { batchId, producedQuantity: 4900, rejectedQuantity: 100 }))).toEqual({ ok: true });
    await expect(step(s, batchId, "sealing", { Temperature: 170 })).rejects.toThrow(/the batch is completed/);
    // Release needs resolved deviations and no hold.
    const release = (password = "secret") => as(app, s, s.qa, (c) => decideBatch(c, deps(s), { batchId, action: "release", credentials: { password } }));
    expect(await release()).toMatchObject({ ok: false, message: "1 deviation(s) not resolved" });
    const dev = (await as(app, s, s.qa, (c) => getBatch(c, batchId))).deviations[0]?.deviationId as string;
    await expect(as(app, s, s.qa, (c) => resolveDeviation(c, { deviationId: dev, decision: "Use as is", ncrRef: " " }))).rejects.toThrow(/NCR number/);
    await expect(as(app, s, s.operator, (c) => resolveDeviation(c, { deviationId: dev, decision: "x", ncrRef: "x" }))).rejects.toThrow(/ops.deviation.resolve/);
    await as(app, s, s.qa, (c) => resolveDeviation(c, { deviationId: dev, decision: "Seal strength verified on retained samples: use as is", ncrRef: "RGI-NCR-031" }));
    await expect(as(app, s, s.qa, (c) => resolveDeviation(c, { deviationId: dev, decision: "x", ncrRef: "x" }))).rejects.toThrow(/already resolved/);
    await expect(as(app, s, s.qa, (c) => resolveDeviation(c, { deviationId: "00000000-0000-0000-0000-000000000000", decision: "x", ncrRef: "x" }))).rejects.toThrow(/unknown deviation/);
    const view = await as(app, s, s.qa, (c) => getBatch(c, batchId));
    const hold = await as(app, s, s.qa, (c) => placeLotHold(c, { lotId: view.lotId, source: "cus.complaint", reference: "RGI-CMP-009", reason: "Complaint check" }));
    expect(await release()).toMatchObject({ ok: false, message: "the lot is on hold" });
    await as(app, s, s.qa, (c) => liftLotHold(c, { holdId: hold, reason: "Unrelated" }));
    await expect(as(app, s, s.warehouse, (c) => recordDispatch(c, { batchId, customer: "City Hospital", quantity: 100, shippedOn: "2026-12-05" }))).rejects.toThrow(/not released/);
    expect(await release("bad")).toMatchObject({ ok: false });
    expect(await release()).toEqual({ ok: true, status: "released" });
    const lot = await as(app, s, s.qa, (c) => getLot(c, { lotNumber: number }));
    expect(lot?.status).toBe("released");
    expect(lot?.history[0]?.signatureId).toBeTruthy();
    expect(lot?.history[0]?.changedByName).toBe("qa");
    // Dispatch and trace.
    await expect(as(app, s, s.warehouse, (c) => recordDispatch(c, { batchId, customer: " ", quantity: 1, shippedOn: "2026-12-05" }))).rejects.toThrow(/customer/);
    await as(app, s, s.warehouse, (c) => recordDispatch(c, { batchId, customer: "City Hospital", quantity: 3000, shippedOn: "2026-12-05", documentRef: "INV-551" }));
    await as(app, s, s.warehouse, (c) => recordDispatch(c, { batchId, customer: "Rural Clinic", quantity: 1000, shippedOn: "2026-12-06" }));
    await as(app, s, s.warehouse, (c) => recordDispatch(c, { batchId, customer: "City Hospital", quantity: 500, shippedOn: "2026-12-07" }));
    await expect(as(app, s, s.warehouse, (c) => recordDispatch(c, { batchId, customer: "X", quantity: 500, shippedOn: "2026-12-07" }))).rejects.toThrow(/only 400 pcs remain/);
    expect(await as(app, s, s.outsider, (c) => consignees(c, number))).toEqual([
      { customer: "City Hospital", quantity: 3500, lastShippedOn: "2026-12-07" },
      { customer: "Rural Clinic", quantity: 1000, lastShippedOn: "2026-12-06" },
    ]);
    const forward = await as(app, s, s.outsider, (c) => traceMaterialForward(c, "F-77"));
    expect(forward.map((f) => [f.number, f.status, f.customers.length])).toEqual([[number, "released", 3]]);
    expect(await as(app, s, s.outsider, (c) => traceMaterialForward(c, "UNKNOWN"))).toEqual([]);
    // The DHR.
    const dhr = await as(app, s, s.outsider, (c) => getBatch(c, batchId));
    expect(dhr).toMatchObject({ status: "released", producedQuantity: 4900, rejectedQuantity: 100, decidedByName: "qa", nextStep: null });
    expect(dhr.records.map((r) => [r.stepKey, r.operatorName, r.equipment])).toEqual([["sealing", "operator", ["RGI-EQ-004"]], ["seal_check", "operator", []]]);
    expect(dhr.materials.map((m) => m.materialLot)).toEqual(["F-77", "P-12"]);
    expect(dhr.deviations[0]).toMatchObject({ parameter: "Temperature", value: 178, rangeText: "165–175 °C", ncrRef: "RGI-NCR-031" });
    await expect(admin.query(`UPDATE ops.batch SET planned_quantity = 1 WHERE id = $1`, [batchId])).rejects.toThrow(/released batch/);
    await expect(admin.query(`UPDATE ops.step_record SET values = '{}' WHERE batch_id = $1`, [batchId])).rejects.toThrow();
    await expect(as(app, s, s.operator, (c) => recordMaterial(c, { batchId, materialLot: "late", item: "x", quantity: 1, unit: "kg" }))).rejects.toThrow(/the batch is released/);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'ops.%' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((e) => e.type)).toEqual(["ops.batch.released", "ops.dispatch.recorded", "ops.dispatch.recorded", "ops.dispatch.recorded"]);
  });

  it("rejects and cancels batches, lists them and keeps tenants apart", async () => {
    const s = await setupTenant(app, admin);
    const a = await as(app, s, s.planner, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 100, unit: "pcs" }));
    await step(s, a.batchId, "sealing", { Temperature: 170 }, { equipment: ["RGI-EQ-004"] });
    await step(s, a.batchId, "seal_check", { "Seal strength": 1.2 });
    await as(app, s, s.operator, (c) => recordMaterial(c, { batchId: a.batchId, materialLot: "F-77", item: "Film", quantity: 1, unit: "kg" }));
    await as(app, s, s.operator, (c) => completeBatch(c, deps(s), { batchId: a.batchId, producedQuantity: 0, rejectedQuantity: 100 }));
    expect(await as(app, s, s.qa, (c) => decideBatch(c, deps(s), { batchId: a.batchId, action: "reject", credentials: secret }))).toMatchObject({ ok: false, code: "reason_required" });
    expect(await as(app, s, s.qa, (c) => decideBatch(c, deps(s), { batchId: a.batchId, action: "reject", reason: "Seal strength failed", credentials: secret }))).toEqual({ ok: true, status: "rejected" });
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: a.number })))?.status).toBe("rejected");
    // A route parameter with only a maximum and no unit; a step without notes.
    await as(app, s, s.admin, (c) => defineProduct(c, { code: "WRAP", name: "Wrap" }));
    await as(app, s, s.admin, (c) => defineRoute(c, { productCode: "WRAP", steps: [{ key: "count", name: "Defect count", kind: "check", parameters: [{ name: "Defects", max: 10 }] }] }));
    const w = await as(app, s, s.planner, (c) => openBatch(c, { productCode: "WRAP", plannedQuantity: 10, unit: "pcs" }));
    await as(app, s, s.operator, (c) => recordMaterial(c, { batchId: w.batchId, materialLot: "F-77", item: "Film", quantity: 1, unit: "kg" }));
    expect(await as(app, s, s.operator, (c) => recordStep(c, { verifier, checks: [] }, { batchId: w.batchId, stepKey: "count", values: { Defects: 12 }, equipment: [], credentials: secret }))).toEqual({ ok: true, deviations: 1 });
    const wv = await as(app, s, s.outsider, (c) => getBatch(c, w.batchId));
    expect([wv.deviations[0]?.rangeText, wv.records[0]?.notes]).toEqual(["…–10", null]);
    expect((await as(app, s, s.outsider, (c) => traceMaterialForward(c, "F-77"))).map((f) => f.number)).toEqual([a.number, w.number]);
    const b = await as(app, s, s.planner, (c) => openBatch(c, { productCode: "POUCH", plannedQuantity: 100, unit: "pcs" }));
    expect(await as(app, s, s.planner, (c) => decideBatch(c, deps(s), { batchId: b.batchId, action: "cancel", reason: "Planning change" }))).toEqual({ ok: true, status: "cancelled" });
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: b.number })))?.status).toBe("rejected");
    const list = await as(app, s, s.outsider, (c) => listBatches(c));
    expect(list.map((x) => [x.number, x.status, x.stepsDone, x.stepsTotal, x.openDeviations])).toEqual([[b.number, "cancelled", 0, 2, 0], [w.number, "in_progress", 1, 1, 1], [a.number, "rejected", 2, 2, 1]]);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'ops.%'`, [s.tenantId]);
    expect(events.rows.map((e) => e.type)).toEqual(["ops.batch.rejected"]);
    expect((await as(app, s, s.qa, (c) => s.gates.evaluate(c, "ops.batch.release", { batchId: "00000000-0000-0000-0000-000000000000" }))).outcome).toBe("fail");
    const other = await setupTenant(app, admin);
    expect(await as(app, other, other.outsider, (c) => listBatches(c))).toEqual([]);
    await expect(as(app, other, other.outsider, (c) => getBatch(c, a.batchId))).rejects.toThrow(/unknown batch/);
  });
});
