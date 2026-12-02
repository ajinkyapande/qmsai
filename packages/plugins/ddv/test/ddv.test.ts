import { describe, expect, it } from "vitest";
import { ddvManifest, DDV_PROJECT_WORKFLOW } from "../src/index";
import {
  addInput,
  addOutput,
  approveInput,
  approveOutput,
  approvePlan,
  cancelProject,
  completeProject,
  createProject,
  decideChange,
  getProject,
  installDdv,
  listProjects,
  projectHistory,
  proposeChange,
  recordReview,
  recordTransfer,
  recordValidation,
  recordVerification,
  supersedeInput,
  supersedeOutput,
  traceability,
} from "../src/design";
import { adminPool, appPool, as, secret, setupTenant, verifier, type DdvSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const deps = (s: DdvSetup) => ({ gates: s.gates, verifier });
const plan = { stages: [{ name: "Concept", reviewPoint: false }, { name: "Design freeze", reviewPoint: true }], responsibilities: "PM leads; QA reviews", resources: "Lab and one engineer" };
const fields = (s: DdvSetup) => ({ name: "Sterilization pouch 150x300", intendedUse: "Sterile barrier for steam sterilization", managerUserId: s.manager, plan });
const create = (s: DdvSetup) => as(app, s, s.manager, (c) => createProject(c, fields(s)));
const mgr = <T,>(s: DdvSetup, fn: Parameters<typeof as<T>>[3]) => as(app, s, s.manager, fn);
const rev = <T,>(s: DdvSetup, fn: Parameters<typeof as<T>>[3]) => as(app, s, s.reviewer, fn);
const apr = <T,>(s: DdvSetup, fn: Parameters<typeof as<T>>[3]) => as(app, s, s.approver, fn);

/** A project in development with one approved input and one approved output covering it. */
async function inDevelopment(s: DdvSetup) {
  const { projectId } = await create(s);
  const { inputId } = await mgr(s, (c) => addInput(c, { projectId, ref: "IN-1", kind: "standard", requirement: "Seal strength meets ISO 11607-1", source: "ISO 11607-1" }));
  await apr(s, (c) => approveInput(c, deps(s), { inputId, credentials: secret }));
  const { outputId } = await mgr(s, (c) => addOutput(c, { projectId, ref: "OUT-1", description: "Pouch specification", documentRef: "RGI-SPEC-001", acceptanceCriteria: "≥ 1.5 N/15 mm", covers: [inputId] }));
  await apr(s, (c) => approveOutput(c, deps(s), { outputId, credentials: secret }));
  expect((await apr(s, (c) => approvePlan(c, deps(s), { projectId, credentials: secret }))).ok).toBe(true);
  return { projectId, inputId, outputId };
}
const verify = (s: DdvSetup, inputId: string, passed = true) =>
  rev(s, (c) => recordVerification(c, deps(s), { inputId, method: "Peel test", criteria: "≥ 1.5 N/15 mm", sampleRationale: "n=30 from three lots", protocolRef: "VP-1", reportRef: "VR-1", performedOn: "2026-11-30", passed, summary: "done", credentials: secret }));
const validate = (s: DdvSetup, projectId: string, passed = true) =>
  rev(s, (c) => recordValidation(c, deps(s), { projectId, representativeProduct: "Pouch 150x300, first production lot", rationale: "Largest size, worst case", evaluationRef: "PE-1", reportRef: "VAL-1", performedOn: "2026-12-01", passed, summary: "fit for use", credentials: secret }));
const transfer = (s: DdvSetup, projectId: string, item: string, passed = true) => mgr(s, (c) => recordTransfer(c, deps(s), { projectId, item, passed, notes: "checked", credentials: secret }));
const reviewIt = (s: DdvSetup, projectId: string, stage: string, decision: "proceed" | "actions_required" = "proceed") =>
  rev(s, (c) => recordReview(c, deps(s), { projectId, stage, participants: [s.manager, s.approver], findings: "ok", decision, credentials: secret }));

describe('@req("DDV-REQ-001") @req("DDV-REQ-002") install and projects', () => {
  it("installs and creates projects with a plan", async () => {
    const bare = await setupTenant(app, admin, { install: false });
    await expect(as(app, bare, bare.admin, (c) => installDdv(c, { scheme: "nope" }))).rejects.toThrow(/unknown numbering scheme/);
    await expect(as(app, bare, bare.manager, (c) => installDdv(c, { scheme: "dp" }))).rejects.toThrow(/permission denied: ddv.admin/);
    await expect(as(app, bare, bare.manager, (c) => createProject(c, fields(bare)))).rejects.toThrow(/not installed/);
    await as(app, bare, bare.admin, (c) => installDdv(c, { scheme: "dp" }));
    await as(app, bare, bare.admin, (c) => installDdv(c, { scheme: "dp" }));
    const s = await setupTenant(app, admin);
    const { projectId, number } = await create(s);
    expect(number).toBe("DP-001");
    const p = await as(app, s, s.outsider, (c) => getProject(c, projectId));
    expect(p).toMatchObject({ name: "Sterilization pouch 150x300", managerName: "manager", status: "planning", riskFileRef: null });
    expect(p.plan.stages).toHaveLength(2);
    await expect(as(app, s, s.outsider, (c) => createProject(c, fields(s)))).rejects.toThrow(/permission denied: ddv.manage/);
    await expect(as(app, s, undefined, (c) => createProject(c, fields(s)))).rejects.toThrow(/no signed-in user/);
    await expect(mgr(s, (c) => createProject(c, { ...fields(s), plan: { ...plan, stages: [] } }))).rejects.toThrow(/at least one stage/);
    await expect(mgr(s, (c) => createProject(c, { ...fields(s), plan: { ...plan, stages: [plan.stages[0]!, plan.stages[0]!] } }))).rejects.toThrow(/stage names must be different/);
    await expect(mgr(s, (c) => createProject(c, { ...fields(s), managerUserId: crypto.randomUUID() }))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.outsider, (c) => getProject(c, crypto.randomUUID()))).rejects.toThrow(/unknown design project/);
    const withRisk = await mgr(s, (c) => createProject(c, { ...fields(s), riskFileRef: "RMF-001" }));
    expect((await as(app, s, s.outsider, (c) => getProject(c, withRisk.projectId))).riskFileRef).toBe("RMF-001");
    expect((await as(app, s, s.outsider, listProjects)).map((x) => x.number)).toEqual(["DP-001", "DP-002"]);
    expect(ddvManifest.id).toBe("ddv");
    expect(DDV_PROJECT_WORKFLOW.key).toBe("ddv.project");
  });
});

describe('@req("DDV-REQ-003") @req("DDV-REQ-004") inputs and outputs', () => {
  it("approves, supersedes and links", async () => {
    const s = await setupTenant(app, admin);
    const { projectId } = await create(s);
    const input = { projectId, ref: "IN-1", kind: "functional" as const, requirement: "Pouch holds 10 kg", source: "Customer brief" };
    const { inputId } = await mgr(s, (c) => addInput(c, input));
    await expect(mgr(s, (c) => addInput(c, input))).rejects.toThrow();
    await expect(rev(s, (c) => addInput(c, { ...input, ref: "IN-2" }))).rejects.toThrow(/permission denied: ddv.manage/);
    await expect(mgr(s, (c) => addOutput(c, { projectId, ref: "OUT-1", description: "d", documentRef: "r", acceptanceCriteria: "c", covers: [inputId] }))).rejects.toThrow(/only cover approved inputs/);
    await expect(mgr(s, (c) => addOutput(c, { projectId, ref: "OUT-1", description: "d", documentRef: "r", acceptanceCriteria: "c", covers: [] }))).rejects.toThrow(/at least one input/);
    await expect(mgr(s, (c) => approveInput(c, deps(s), { inputId, credentials: secret }))).rejects.toThrow(/permission denied: ddv.approve/);
    expect(await apr(s, (c) => approveInput(c, deps(s), { inputId, credentials: { password: "wrong" } }))).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await apr(s, (c) => approveInput(c, deps(s), { inputId, credentials: secret }))).toEqual({ ok: true });
    await expect(apr(s, (c) => approveInput(c, deps(s), { inputId, credentials: secret }))).rejects.toThrow(/not a draft/);
    await expect(apr(s, (c) => approveInput(c, deps(s), { inputId: crypto.randomUUID(), credentials: secret }))).rejects.toThrow(/unknown design input/);
    await expect(admin.query(`UPDATE ddv.input SET requirement = 'x' WHERE id = $1`, [inputId])).rejects.toThrow(/cannot be changed/);
    const { outputId } = await mgr(s, (c) => addOutput(c, { projectId, ref: "OUT-1", description: "Spec", documentRef: "SPEC-1", acceptanceCriteria: "10 kg", covers: [inputId, inputId] }));
    await expect(apr(s, (c) => approveOutput(c, deps(s), { outputId: crypto.randomUUID(), credentials: secret }))).rejects.toThrow(/unknown design output/);
    expect(await apr(s, (c) => approveOutput(c, deps(s), { outputId, credentials: { password: "wrong" } }))).toMatchObject({ ok: false });
    await apr(s, (c) => approveOutput(c, deps(s), { outputId, credentials: secret }));
    await expect(admin.query(`UPDATE ddv.output SET description = 'x' WHERE id = $1`, [outputId])).rejects.toThrow(/cannot be changed/);
    const again = { reason: "Customer raised the load", ref: "IN-1b", kind: "functional" as const, requirement: "Pouch holds 12 kg", source: "Customer brief rev 2" };
    await expect(mgr(s, (c) => supersedeInput(c, { inputId, ...again, reason: " " }))).rejects.toThrow(/reason is required/);
    await expect(mgr(s, (c) => supersedeInput(c, { inputId: crypto.randomUUID(), ...again }))).rejects.toThrow(/unknown design input/);
    const next = await mgr(s, (c) => supersedeInput(c, { inputId, ...again }));
    await expect(mgr(s, (c) => supersedeInput(c, { inputId, ...again }))).rejects.toThrow(/only an approved input/);
    await expect(admin.query(`UPDATE ddv.input SET status = 'approved' WHERE id = $1`, [inputId])).rejects.toThrow(/cannot be changed/);
    await apr(s, (c) => approveInput(c, deps(s), { inputId: next.inputId, credentials: secret }));
    const out2 = { reason: "Re-specified for 12 kg", ref: "OUT-1b", description: "Spec rev 2", documentRef: "SPEC-1b", acceptanceCriteria: "12 kg", covers: [next.inputId] };
    await expect(mgr(s, (c) => supersedeOutput(c, { outputId, ...out2, reason: "" }))).rejects.toThrow(/reason is required/);
    await expect(mgr(s, (c) => supersedeOutput(c, { outputId: crypto.randomUUID(), ...out2 }))).rejects.toThrow(/unknown design output/);
    await mgr(s, (c) => supersedeOutput(c, { outputId, ...out2 }));
    await expect(mgr(s, (c) => supersedeOutput(c, { outputId, ...out2 }))).rejects.toThrow(/only an approved output/);
    const p = await as(app, s, s.outsider, (c) => getProject(c, projectId));
    expect(p.inputs.map((i) => [i.ref, i.status, i.supersedesRef])).toEqual([["IN-1", "superseded", null], ["IN-1b", "approved", "IN-1"]]);
    expect(p.outputs.map((o) => [o.ref, o.status])).toEqual([["OUT-1", "superseded"], ["OUT-1b", "draft"]]);
    expect(p.outputs[0]?.covers).toEqual(["IN-1"]);
  });
});

describe('@req("DDV-REQ-005") @req("DDV-REQ-006") @req("DDV-REQ-007") @req("DDV-REQ-008") reviews, V&V, transfer', () => {
  it("records signed, append-only evidence in development only", async () => {
    const s = await setupTenant(app, admin);
    const early = await create(s);
    await expect(reviewIt(s, early.projectId, "Concept")).rejects.toThrow(/not possible while the project is planning/);
    await expect(validate(s, early.projectId)).rejects.toThrow(/validation is not possible/);
    await expect(transfer(s, early.projectId, "x")).rejects.toThrow(/design transfer is not possible/);
    const { projectId, inputId } = await inDevelopment(s);
    await expect(reviewIt(s, projectId, "Nope")).rejects.toThrow(/not a stage of the plan/);
    await expect(rev(s, (c) => recordReview(c, deps(s), { projectId, stage: "Concept", participants: [crypto.randomUUID()], findings: "f", decision: "proceed", credentials: secret }))).rejects.toThrow(/active users/);
    await expect(mgr(s, (c) => recordReview(c, deps(s), { projectId, stage: "Concept", participants: [s.manager], findings: "f", decision: "proceed", credentials: secret }))).rejects.toThrow(/permission denied: ddv.review/);
    expect(await rev(s, (c) => recordReview(c, deps(s), { projectId, stage: "Concept", participants: [s.manager], findings: "f", decision: "proceed", credentials: { password: "x" } }))).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await reviewIt(s, projectId, "Concept", "actions_required")).toEqual({ ok: true });
    expect(await verify(s, inputId)).toEqual({ ok: true });
    expect(await rev(s, (c) => recordVerification(c, deps(s), { inputId, method: "m", criteria: "c", sampleRationale: "r", protocolRef: "p", reportRef: "r", performedOn: "2026-11-30", passed: true, summary: "s", credentials: { password: "x" } }))).toMatchObject({ ok: false });
    await expect(verify(s, crypto.randomUUID())).rejects.toThrow(/unknown design input/);
    expect(await validate(s, projectId, false)).toEqual({ ok: true });
    expect(await rev(s, (c) => recordValidation(c, deps(s), { projectId, representativeProduct: "p", rationale: "r", reportRef: "v", performedOn: "2026-12-01", passed: true, summary: "s", credentials: { password: "x" } }))).toMatchObject({ ok: false });
    await validate(s, projectId);
    expect(await rev(s, (c) => recordValidation(c, deps(s), { projectId, representativeProduct: "p", rationale: "r", reportRef: "v", performedOn: "2026-12-01", passed: true, summary: "s", credentials: secret }))).toEqual({ ok: true });
    expect(await mgr(s, (c) => recordTransfer(c, deps(s), { projectId, item: "Work instruction issued", passed: true, notes: "n", credentials: { password: "x" } }))).toMatchObject({ ok: false });
    await transfer(s, projectId, "Work instruction issued");
    const p = await as(app, s, s.outsider, (c) => getProject(c, projectId));
    expect(p.reviews[0]).toMatchObject({ stage: "Concept", participants: ["approver", "manager"], decision: "actions_required" });
    expect(p.verifications).toHaveLength(1);
    expect(p.validations.map((v) => v.passed)).toEqual([false, true, true]);
    expect(p.validations[1]?.evaluationRef).toBe("PE-1");
    expect(p.validations[2]?.evaluationRef).toBeNull();
    expect(p.transfers).toHaveLength(1);
    await expect(admin.query(`UPDATE ddv.review SET findings = 'x'`)).rejects.toThrow();
    await expect(admin.query(`DELETE FROM ddv.verification`)).rejects.toThrow();
    // A draft or superseded input cannot be verified.
    const draft = await mgr(s, (c) => addInput(c, { projectId, ref: "IN-9", kind: "other", requirement: "r", source: "s" }));
    await expect(verify(s, draft.inputId)).rejects.toThrow(/only an approved input can be verified/);
  });
});

describe('@req("DDV-REQ-009") design changes', () => {
  it("proposes and decides changes, publishes the event, and works after completion", async () => {
    const s = await setupTenant(app, admin);
    const early = await create(s);
    await expect(mgr(s, (c) => proposeChange(c, { projectId: early.projectId, description: "d", significance: "s", effectDelivered: "e", effectRisk: "r", needsVerification: true, needsValidation: false }))).rejects.toThrow(/not possible while the project is planning/);
    const { projectId } = await inDevelopment(s);
    const ch = { projectId, description: "Thicker film", significance: "Affects barrier", effectDelivered: "None on lots shipped", effectRisk: "Risk file RMF-001 reviewed", needsVerification: true, needsValidation: false };
    const first = await mgr(s, (c) => proposeChange(c, { ...ch, changeRef: "RGI-CC-0009" }));
    const second = await mgr(s, (c) => proposeChange(c, ch));
    expect([first.seq, second.seq]).toEqual([1, 2]);
    await expect(mgr(s, (c) => decideChange(c, deps(s), { changeId: first.changeId, decision: "approved", reason: "ok", credentials: secret }))).rejects.toThrow(/permission denied: ddv.approve/);
    await expect(apr(s, (c) => decideChange(c, deps(s), { changeId: first.changeId, decision: "approved", reason: " ", credentials: secret }))).rejects.toThrow(/reason is required/);
    await expect(apr(s, (c) => decideChange(c, deps(s), { changeId: crypto.randomUUID(), decision: "approved", reason: "ok", credentials: secret }))).rejects.toThrow(/unknown design change/);
    expect(await apr(s, (c) => decideChange(c, deps(s), { changeId: first.changeId, decision: "approved", reason: "Impact acceptable", credentials: { password: "x" } }))).toMatchObject({ ok: false });
    expect(await apr(s, (c) => decideChange(c, deps(s), { changeId: first.changeId, decision: "approved", reason: "Impact acceptable", credentials: secret }))).toEqual({ ok: true });
    expect(await apr(s, (c) => decideChange(c, deps(s), { changeId: second.changeId, decision: "rejected", reason: "Not needed", credentials: secret }))).toEqual({ ok: true });
    await expect(apr(s, (c) => decideChange(c, deps(s), { changeId: second.changeId, decision: "approved", reason: "ok", credentials: secret }))).rejects.toThrow(/already rejected/);
    const events = await admin.query(`SELECT payload FROM kernel.outbox WHERE type = 'ddv.change.approved' AND tenant_id = $1`, [s.tenantId]);
    expect(events.rows.map((r) => r.payload)).toEqual([{ projectId, number: "DP-002", seq: 1, needsVerification: true, needsValidation: false, changeRef: "RGI-CC-0009" }]);
    const p = await as(app, s, s.outsider, (c) => getProject(c, projectId));
    expect(p.changes.map((c) => [c.seq, c.status, c.decidedByName])).toEqual([[1, "approved", "approver"], [2, "rejected", "approver"]]);
  });
});

describe('@req("DDV-REQ-010") @req("DDV-REQ-011") @req("DDV-REQ-012") completion gate, status, file', () => {
  it("completes only with a complete design file", async () => {
    const s = await setupTenant(app, admin);
    const { projectId, inputId } = await inDevelopment(s);
    const done = () => apr(s, (c) => completeProject(c, deps(s), { projectId, credentials: secret }));
    const blocked = await done();
    expect(blocked).toMatchObject({ ok: false, code: "gate_failed" });
    for (const piece of ["without a passing verification", "no passing design validation", 'without a "proceed" review: Design freeze', "no design transfer item"]) expect((blocked as { message: string }).message).toContain(piece);
    expect(await as(app, s, s.outsider, (c) => traceability(c, projectId))).toEqual([{ input: "IN-1", requirement: "Seal strength meets ISO 11607-1", outputs: ["OUT-1"], verification: "none" }]);
    await verify(s, inputId, false);
    expect((await as(app, s, s.outsider, (c) => traceability(c, projectId)))[0]?.verification).toBe("failed");
    await verify(s, inputId);
    expect((await as(app, s, s.outsider, (c) => traceability(c, projectId)))[0]?.verification).toBe("passed");
    await validate(s, projectId);
    await reviewIt(s, projectId, "Design freeze", "actions_required");
    await transfer(s, projectId, "Work instruction issued");
    await transfer(s, projectId, "Packaging line trial", false);
    const change = await mgr(s, (c) => proposeChange(c, { projectId, description: "d", significance: "s", effectDelivered: "e", effectRisk: "r", needsVerification: false, needsValidation: false }));
    const still = await done();
    for (const piece of ['without a "proceed" review: Design freeze', "transfer items not passed: Packaging line trial", "a design change is awaiting decision"]) expect((still as { message: string }).message).toContain(piece);
    await reviewIt(s, projectId, "Design freeze");
    await transfer(s, projectId, "Packaging line trial");
    await apr(s, (c) => decideChange(c, deps(s), { changeId: change.changeId, decision: "rejected", reason: "No", credentials: secret }));
    // An uncovered input and an unverified input block completion.
    const extra = await mgr(s, (c) => addInput(c, { projectId, ref: "IN-2", kind: "regulatory", requirement: "r", source: "s" }));
    await apr(s, (c) => approveInput(c, deps(s), { inputId: extra.inputId, credentials: secret }));
    expect(((await done()) as { message: string }).message).toContain("inputs without an approved output: IN-2");
    await mgr(s, (c) => supersedeInput(c, { inputId: extra.inputId, reason: "Not applicable", ref: "IN-2b", kind: "regulatory", requirement: "r2", source: "s" }));
    const ok = await done();
    expect(ok).toEqual({ ok: true, status: "completed" });
    expect((await as(app, s, s.outsider, (c) => listProjects(c)))[0]).toMatchObject({ status: "completed", approvedInputs: 1, verifiedInputs: 1 });
    await expect(mgr(s, (c) => addInput(c, { projectId, ref: "IN-3", kind: "other", requirement: "r", source: "s" }))).rejects.toThrow(/not possible while the project is completed/);
    await expect(admin.query(`UPDATE ddv.project SET name = 'x' WHERE id = $1`, [projectId])).rejects.toThrow(/cannot be changed/);
    const late = await mgr(s, (c) => proposeChange(c, { projectId, description: "Post-market change", significance: "s", effectDelivered: "e", effectRisk: "r", needsVerification: true, needsValidation: true }));
    expect(late.seq).toBe(2);
    const history = await as(app, s, s.outsider, (c) => projectHistory(c, projectId));
    expect(history.map((h) => h.action)).toEqual(expect.arrayContaining(["ddv.project.created", "ddv.input.added", "ddv.output.approved", "ddv.review.recorded", "ddv.change.proposed", "ddv.input.superseded"]));
    expect(history.length).toBeGreaterThan(15);
  });

  it("completes with no review points and a passing file, and cancels with a reason", async () => {
    const s = await setupTenant(app, admin);
    const { projectId } = await mgr(s, (c) => createProject(c, { ...fields(s), plan: { ...plan, stages: [{ name: "Concept", reviewPoint: false }] } }));
    const empty = await apr(s, (c) => approvePlan(c, deps(s), { projectId, credentials: secret }));
    expect(empty.ok).toBe(true);
    expect(((await apr(s, (c) => completeProject(c, deps(s), { projectId, credentials: secret }))) as { message: string }).message).toContain("no approved design input");
    expect(await mgr(s, (c) => cancelProject(c, deps(s), { projectId, reason: "" }))).toMatchObject({ ok: false, code: "reason_required" });
    expect(await mgr(s, (c) => cancelProject(c, deps(s), { projectId, reason: "Product dropped" }))).toEqual({ ok: true, status: "cancelled" });
    expect(await apr(s, (c) => approvePlan(c, deps(s), { projectId, credentials: secret }))).toMatchObject({ ok: false });
    await expect(mgr(s, (c) => addInput(c, { projectId, ref: "IN-1", kind: "other", requirement: "r", source: "s" }))).rejects.toThrow(/cancelled/);
  });
});
