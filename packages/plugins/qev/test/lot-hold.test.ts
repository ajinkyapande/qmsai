import { getLot, lotUsable, registerLot, setLotStatus, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { actOnNc, getNc, raiseNc, recordReworkVerification, type NcActionInput } from "../src/nc";
import { adminPool, appPool, as, setupTenant, signature, verifier, type QevSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const nc = (lotRef: string) => ({ description: "Seal width below spec", stage: "in_process" as const, product: "Pouch 100x200", lotRef, severityCode: "MINOR" });
const act = (s: QevSetup, ncId: string, input: NcActionInput, sig = true) =>
  as(app, s, s.qa, (c) => actOnNc(c, { gates: s.gates, verifier }, { ncId, ...input, ...(sig ? { signature } : {}) }));
const lot = (s: QevSetup, lotNumber: string, status?: "released") =>
  withTenant(app, { tenantId: s.tenantId, userId: s.qa }, async (c) => {
    const id = await registerLot(c, { lotNumber, item: "Pouch 100x200", kind: "product", origin: "ops" });
    if (status) await setLotStatus(c, { lotId: id, status, reason: "Batch release" });
    return id;
  });
const usable = (s: QevSetup, lotNumber: string) => as(app, s, s.qa, (c) => lotUsable(c, { lotNumber }));
const evaluateAndDispose = async (s: QevSetup, ncId: string, d: NcActionInput) => {
  await act(s, ncId, { action: "evaluate", investigationNeeded: true });
  await act(s, ncId, d);
};

describe('@req("QEV-REQ-016") lot hold from a nonconformance', () => {
  it("holds the lot, lifts the hold on closure and keeps the release decision", async () => {
    const s = await setupTenant(app, admin);
    await lot(s, "L-A", "released");
    expect(await usable(s, "L-A")).toBe(true);
    const r = await as(app, s, s.operator, (c) => raiseNc(c, nc("L-A")));
    expect(await usable(s, "L-A")).toBe(false);
    expect((await as(app, s, s.qa, (c) => getNc(c, r.ncId))).lot).toMatchObject({ lotNumber: "L-A", status: "released", onHold: true });
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-A" })))?.holds[0]).toMatchObject({ source: "qev.nc", reference: r.number });
    await evaluateAndDispose(s, r.ncId, { action: "disposition", disposition: "rework", reworkProcedure: "RGI-SOP-PRD-010" });
    await as(app, s, s.qa, (c) => recordReworkVerification(c, { ncId: r.ncId, result: "Peel test pass", passed: true }));
    expect(await act(s, r.ncId, { action: "close" })).toEqual({ ok: true, status: "closed" });
    expect(await usable(s, "L-A")).toBe(true);
    expect((await as(app, s, s.qa, (c) => getNc(c, r.ncId))).lot).toMatchObject({ status: "released", onHold: false });
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-A" })))?.holds[0]?.liftReason).toBe(`Nonconformance ${r.number} closed`);
  });

  it("rejects the lot when the disposition is reject or return to supplier", async () => {
    const s = await setupTenant(app, admin);
    await lot(s, "L-B");
    const r = await as(app, s, s.operator, (c) => raiseNc(c, nc("L-B")));
    await evaluateAndDispose(s, r.ncId, { action: "disposition", disposition: "reject" });
    await act(s, r.ncId, { action: "close" });
    const l = await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-B" }));
    expect(l?.status).toBe("rejected");
    expect(l?.holds.map((h) => h.liftedAt !== null)).toEqual([true]);
    expect(l?.history[0]?.reason).toBe(`Nonconformance ${r.number}: disposition reject`);
    await lot(s, "L-C");
    const back = await as(app, s, s.operator, (c) => raiseNc(c, nc("L-C")));
    await evaluateAndDispose(s, back.ncId, { action: "disposition", disposition: "return_to_supplier" });
    await act(s, back.ncId, { action: "close" });
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-C" })))?.history[0]?.reason).toBe(`Nonconformance ${back.number}: disposition return to supplier`);
    // The lot may already be rejected by someone else before the NCR closes.
    await lot(s, "L-D");
    const late = await as(app, s, s.operator, (c) => raiseNc(c, nc("L-D")));
    await evaluateAndDispose(s, late.ncId, { action: "disposition", disposition: "reject" });
    await withTenant(app, { tenantId: s.tenantId, userId: s.qa }, async (c) => setLotStatus(c, { lotId: (await getLot(c, { lotNumber: "L-D" }) as { lotId: string }).lotId, status: "rejected", reason: "Rejected by QA first" }));
    await act(s, late.ncId, { action: "close" });
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-D" })))?.history).toHaveLength(1);
  });

  it("does nothing for unknown or already rejected lots, and lifts the hold when an NCR is cancelled", async () => {
    const s = await setupTenant(app, admin);
    const none = await as(app, s, s.operator, (c) => raiseNc(c, nc("NOT-REGISTERED")));
    expect((await as(app, s, s.qa, (c) => getNc(c, none.ncId))).lot).toBeNull();
    const rejected = await lot(s, "L-E");
    await withTenant(app, { tenantId: s.tenantId, userId: s.qa }, (c) => setLotStatus(c, { lotId: rejected, status: "rejected", reason: "Scrapped" }));
    await as(app, s, s.operator, (c) => raiseNc(c, nc("L-E")));
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-E" })))?.holds).toEqual([]);
    await lot(s, "L-F", "released");
    const r = await as(app, s, s.operator, (c) => raiseNc(c, nc("L-F")));
    expect(await usable(s, "L-F")).toBe(false);
    expect(await act(s, r.ncId, { action: "cancel", reason: "Raised on the wrong lot" }, false)).toEqual({ ok: true, status: "cancelled" });
    expect(await usable(s, "L-F")).toBe(true);
    expect((await as(app, s, s.qa, (c) => getLot(c, { lotNumber: "L-F" })))?.holds[0]?.liftReason).toBe(`Nonconformance ${r.number} cancelled`);
  });
});
