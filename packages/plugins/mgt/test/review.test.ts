import { assignRole, createUser, defineNumberingScheme, defineRole, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { defineObjective, recordMeasurement } from "../src/objectives";
import { actOnReview, addReviewAction, addReviewOutput, compileReviewInputs, completeReviewAction, configureReviews, getReview, listMyReviewActions, listReviews, planReview, setInputNotes, type ReviewAction, type ReviewInputProvider } from "../src/review";
import { raiseChange } from "../src/changes";
import { adminPool, appPool, as, request, setupTenant, verifier } from "./helpers";

const admin = adminPool();
const app = appPool();

async function setup(options: { configure?: boolean; interval?: number | null } = {}) {
  const s = await setupTenant(app, admin);
  const extra = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
    await defineRole(c, { key: "mr", name: "MR", permissions: ["mgt.review.prepare", "mgt.objective.manage"] });
    await defineRole(c, { key: "top", name: "Top", permissions: ["mgt.review.approve"] });
    await defineNumberingScheme(c, { key: "mrm", pattern: "MRM-{SEQ}", padding: 3 });
    const make = async (email: string, role: string) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return { mr: await make("mr@x.example", "mr"), ceo: await make("ceo@x.example", "top") };
  });
  if (options.configure !== false) await as(app, s, s.admin, (c) => configureReviews(c, { reviewScheme: "mrm", intervalMonths: options.interval === undefined ? 12 : options.interval }));
  return { ...s, ...extra };
}
type S = Awaited<ReturnType<typeof setup>>;
const plan = (s: S, extra: Record<string, unknown> = {}) => ({ title: "Annual MRM 2026", plannedDate: "2026-12-20", periodFrom: "2026-01-01", periodTo: "2026-12-31", chairUserId: s.ceo, attendeeIds: [s.mr, s.qaHead], ...extra });
const act = (s: S, userId: string, reviewId: string, action: ReviewAction, extra: { minutes?: string; reason?: string; password?: string; sig?: boolean } = {}) =>
  as(app, s, userId, (c) =>
    actOnReview(c, { gates: s.gates, verifier }, { reviewId, action, ...(extra.sig === false ? {} : { signature: { credentials: { password: extra.password ?? "secret" } } }), ...(extra.minutes ? { minutes: extra.minutes } : {}), ...(extra.reason ? { reason: extra.reason } : {}) }),
  );
/** Providers the app would register from other plugins (here: fixed lines). */
const providers: ReviewInputProvider[] = [
  { clause: "d", source: "Internal audits", collect: async (_c, p) => [`2 audits in ${p.from.slice(0, 4)}, 1 minor NC`] },
  { clause: "g", source: "CAPA", collect: async () => ["3 corrective CAPAs, 1 overdue"] },
];

describe('@req("MGT-REQ-030") @req("MGT-REQ-031") @req("MGT-REQ-032") review setup, plan and pack', () => {
  it("configures, plans with a top-management chair and compiles inputs a–l from providers and MGT", async () => {
    const bare = await setup({ configure: false });
    await expect(as(app, bare, bare.mr, (c) => planReview(c, plan(bare)))).rejects.toThrow(/not configured/);
    await expect(as(app, bare, bare.admin, (c) => configureReviews(c, { reviewScheme: "nope", intervalMonths: null }))).rejects.toThrow(/unknown numbering scheme/);
    const notInstalled = await setupTenant(app, admin, { install: false });
    await expect(as(app, notInstalled, notInstalled.admin, (c) => configureReviews(c, { reviewScheme: "cc", intervalMonths: null }))).rejects.toThrow(/not installed/);
    const s = await setup();
    await expect(as(app, s, s.mr, (c) => planReview(c, plan(s, { chairUserId: s.mr })))).rejects.toThrow(/chair must hold/);
    await expect(as(app, s, s.mr, (c) => planReview(c, plan(s, { periodTo: "2025-12-31" })))).rejects.toThrow(/ends before/);
    await expect(as(app, s, s.mr, (c) => planReview(c, plan(s, { attendeeIds: ["00000000-0000-0000-0000-000000000000"] })))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.qa, (c) => planReview(c, plan(s)))).rejects.toThrow(/mgt.review.prepare/);
    const { reviewId, number } = await as(app, s, s.mr, (c) => planReview(c, plan(s)));
    expect(number).toBe("MRM-001");
    // Data MGT owns: an objective with a value and a change.
    const obj = await as(app, s, s.mr, (c) => defineObjective(c, { ref: "QO-1", statement: "Complaints", metric: "per 10k", direction: "lower", target: 2, ownerUserId: s.mr, period: "monthly", startDate: "2026-01-01", endDate: "2026-12-31" }));
    await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: obj, periodStart: "2026-01-01", actual: 3 }));
    const obj2 = await as(app, s, s.mr, (c) => defineObjective(c, { ref: "QO-2", statement: "Delivery", metric: "Delivery", unit: "%", direction: "higher", target: 95, ownerUserId: s.mr, period: "monthly", startDate: "2026-01-01", endDate: "2026-12-31" }));
    await as(app, s, s.mr, (c) => recordMeasurement(c, { objectiveId: obj2, periodStart: "2026-01-01", actual: 97 }));
    await as(app, s, s.mr, (c) => defineObjective(c, { ref: "QO-3", statement: "Training", metric: "% trained", direction: "higher", target: 100, ownerUserId: s.mr, period: "yearly", startDate: "2026-01-01", endDate: "2026-12-31" }));
    await as(app, s, s.initiator, (c) => raiseChange(c, request));
    const counts = await as(app, s, s.mr, (c) => compileReviewInputs(c, { reviewId, providers }));
    expect(counts).toMatchObject({ d: 1, e: 3, g: 1, i: 0, j: 1, a: 0 });
    let r = await as(app, s, s.outsider, (c) => getReview(c, reviewId));
    expect(r.inputs.find((i) => i.clause === "e")?.lines.map((l) => l.text)).toEqual(["QO-1 Complaints: 3 (red) vs target 2", "QO-2 Delivery: 97 % (green) vs target 95 %", "QO-3 Training: no value yet"]);
    expect(r.inputs.find((i) => i.clause === "d")?.lines).toEqual([{ source: "Internal audits", text: "2 audits in 2026, 1 minor NC" }]);
    expect(r.inputs.map((i) => i.title)).toContain("Applicable new or revised regulatory requirements");
    await as(app, s, s.mr, (c) => setInputNotes(c, { reviewId, clause: "k", notes: "Automate seal checks" }));
    await as(app, s, s.mr, (c) => setInputNotes(c, { reviewId, clause: "k", notes: " " }));
    expect((await as(app, s, s.outsider, (c) => getReview(c, reviewId))).inputs.find((i) => i.clause === "k")?.notes).toBeNull();
    expect(r.attendees).toEqual(["mr", "qahead"]);
    const note = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'mgt.review_planned'`, [s.tenantId]);
    expect(note.rows.map((n) => n.user_id)).toEqual([s.ceo]);
    await expect(as(app, s, s.outsider, (c) => getReview(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown review/);
    r = await as(app, s, s.outsider, (c) => getReview(c, reviewId));
    expect(r.status).toBe("planned");
  });
});

describe('@req("MGT-REQ-033") @req("MGT-REQ-034") @req("MGT-REQ-035") outputs, minutes, actions, closure', () => {
  it("needs a complete pack and an output, the chair signs, actions close the review, pack is frozen", async () => {
    const s = await setup();
    const { reviewId } = await as(app, s, s.mr, (c) => planReview(c, plan(s)));
    await as(app, s, s.mr, (c) => compileReviewInputs(c, { reviewId, providers }));
    expect(await act(s, s.ceo, reviewId, "hold", { minutes: "x" })).toMatchObject({ ok: false, message: /inputs without data or a note: a, b, c/ });
    for (const clause of ["a", "b", "c", "e", "f", "h", "i", "j", "k", "l"] as const) await as(app, s, s.mr, (c) => setInputNotes(c, { reviewId, clause, notes: "Reviewed — nothing further" }));
    expect(await act(s, s.ceo, reviewId, "hold", { minutes: "x" })).toMatchObject({ ok: false, message: "record at least one decision (output)" });
    await expect(as(app, s, s.mr, (c) => addReviewOutput(c, { reviewId, clause: "d", decision: " " }))).rejects.toThrow(/decision/);
    const out = await as(app, s, s.mr, (c) => addReviewOutput(c, { reviewId, clause: "d", decision: "Hire a second QC inspector" }));
    await expect(as(app, s, s.mr, (c) => addReviewAction(c, { reviewId, outputId: "00000000-0000-0000-0000-000000000000", description: "x", ownerUserId: s.mr, dueDate: "2027-03-31" }))).rejects.toThrow(/unknown output/);
    await expect(as(app, s, s.mr, (c) => addReviewAction(c, { reviewId, outputId: out, description: " ", ownerUserId: s.mr, dueDate: "2027-03-31" }))).rejects.toThrow(/describe/);
    await expect(as(app, s, s.mr, (c) => addReviewAction(c, { reviewId, outputId: out, description: "x", ownerUserId: "00000000-0000-0000-0000-000000000000", dueDate: "2027-03-31" }))).rejects.toThrow(/active user/);
    const a1 = await as(app, s, s.mr, (c) => addReviewAction(c, { reviewId, outputId: out, description: "Recruit QC inspector", ownerUserId: s.qaHead, dueDate: "2027-03-31" }));
    expect(await act(s, s.mr, reviewId, "hold", { minutes: "x" })).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, s.ceo, reviewId, "hold")).toMatchObject({ ok: false, message: /minutes/ });
    expect(await act(s, s.ceo, reviewId, "hold", { minutes: "Reviewed all inputs; one resource decision.", password: "bad" })).toMatchObject({ ok: false });
    expect(await act(s, s.ceo, reviewId, "hold", { minutes: "Reviewed all inputs; one resource decision." })).toEqual({ ok: true, status: "held" });
    // Pack frozen; actions continue.
    await expect(as(app, s, s.mr, (c) => setInputNotes(c, { reviewId, clause: "a", notes: "late" }))).rejects.toThrow(/can no longer change/);
    await expect(admin.query(`UPDATE mgt.review_input SET notes = 'x' WHERE review_id = $1`, [reviewId])).rejects.toThrow(/pack of a held review/);
    await expect(admin.query(`UPDATE mgt.review SET minutes = 'x' WHERE id = $1`, [reviewId])).rejects.toThrow(/minutes of a held review/);
    const a2 = await as(app, s, s.mr, (c) => addReviewAction(c, { reviewId, outputId: out, description: "Budget approval", ownerUserId: s.mr, dueDate: "2027-01-31" }));
    expect((await as(app, s, s.qaHead, (c) => listMyReviewActions(c, s.qaHead))).map((x) => x.description)).toEqual(["Recruit QC inspector"]);
    expect(await act(s, s.mr, reviewId, "close", { sig: false })).toMatchObject({ ok: false, message: "2 action(s) still open" });
    await expect(as(app, s, s.qa, (c) => completeReviewAction(c, { actionId: a1, evidence: "x" }))).rejects.toThrow(/only the owner/);
    await expect(as(app, s, s.qaHead, (c) => completeReviewAction(c, { actionId: a1, evidence: " " }))).rejects.toThrow(/evidence/);
    await as(app, s, s.qaHead, (c) => completeReviewAction(c, { actionId: a1, evidence: "Joined 2027-02-01" }));
    await expect(as(app, s, s.qaHead, (c) => completeReviewAction(c, { actionId: a1, evidence: "again" }))).rejects.toThrow(/already done/);
    await as(app, s, s.mr, (c) => completeReviewAction(c, { actionId: a2, evidence: "Approved by CEO" }));
    await expect(as(app, s, s.mr, (c) => completeReviewAction(c, { actionId: "00000000-0000-0000-0000-000000000000", evidence: "x" }))).rejects.toThrow(/unknown action/);
    expect((await as(app, s, s.outsider, (c) => listReviews(c)))[0]).toMatchObject({ status: "held", openActions: 0 });
    expect(await act(s, s.mr, reviewId, "close", { sig: false })).toEqual({ ok: true, status: "closed" });
    await expect(as(app, s, s.mr, (c) => addReviewAction(c, { reviewId, outputId: out, description: "late", ownerUserId: s.mr, dueDate: "2027-01-31" }))).rejects.toThrow(/review is closed/);
    await expect(admin.query(`UPDATE mgt.review_action SET evidence = 'x' WHERE review_id = $1`, [reviewId])).rejects.toThrow(/closed review/);
    await expect(admin.query(`UPDATE mgt.review SET title = 'x' WHERE id = $1`, [reviewId])).rejects.toThrow(/closed review/);
    const due = await admin.query(`SELECT kind, status FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'mgt.review_due'`, [s.tenantId]);
    expect(due.rows).toEqual([{ kind: "mgt.review_due", status: "open" }]);
    // The next review sees the earlier actions as input (i).
    const next = await as(app, s, s.mr, (c) => planReview(c, plan(s, { title: "MRM 2027", plannedDate: "2027-12-20", periodFrom: "2027-01-01", periodTo: "2027-12-31" })));
    await as(app, s, s.mr, (c) => compileReviewInputs(c, { reviewId: next.reviewId, providers: [] }));
    const lines = (await as(app, s, s.outsider, (c) => getReview(c, next.reviewId))).inputs.find((i) => i.clause === "i")?.lines.map((l) => l.text);
    expect(lines).toEqual(["MRM-001: Recruit QC inspector — done (Joined 2027-02-01)", "MRM-001: Budget approval — done (Approved by CEO)"]);
    expect(await act(s, s.mr, next.reviewId, "cancel", { reason: "Merged with the 2028 review", sig: false })).toEqual({ ok: true, status: "cancelled" });
    const events = await admin.query(`SELECT count(*)::int AS n FROM kernel.outbox WHERE tenant_id = $1 AND type = 'mgt.review.held'`, [s.tenantId]);
    expect(events.rows[0].n).toBe(1);
    // Without an interval no next review is scheduled; other tenants see nothing.
    const noInterval = await setup({ interval: null });
    const nr = await as(app, noInterval, noInterval.mr, (c) => planReview(c, plan(noInterval)));
    for (const clause of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"] as const) await as(app, noInterval, noInterval.mr, (c) => setInputNotes(c, { reviewId: nr.reviewId, clause, notes: "n/a" }));
    await as(app, noInterval, noInterval.mr, (c) => addReviewOutput(c, { reviewId: nr.reviewId, clause: "a", decision: "Keep the QMS as is" }));
    expect(await act(noInterval, noInterval.ceo, nr.reviewId, "hold", { minutes: "Short review" })).toMatchObject({ ok: true });
    expect((await admin.query(`SELECT 1 FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'mgt.review_due'`, [noInterval.tenantId])).rowCount).toBe(0);
    expect(await as(app, noInterval, noInterval.outsider, (c) => listReviews(c))).toHaveLength(1);
    await expect(as(app, noInterval, noInterval.outsider, (c) => getReview(c, reviewId))).rejects.toThrow(/unknown review/);
  });
});
