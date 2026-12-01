import { describe, expect, it } from "vitest";
import { contentHash } from "../src/esign/canonical";
import type { CredentialVerifier } from "../src/esign/signature";
import { GateRegistry } from "../src/gates/registry";
import { assignRole, createUser, defineRole, setUserStatus } from "../src/identity/users";
import { withTenant } from "../src/tenancy/with-tenant";
import { parseWorkflowDefinition, publishWorkflowDefinition, type WorkflowDefinitionInput } from "../src/workflow/definition";
import { getWorkflowInstance, startWorkflow, transition, type TransitionInput } from "../src/workflow/engine";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool(20);

const verifier: CredentialVerifier = { verify: async (_u, c) => ({ ok: c.password === "secret", method: "password" }) };
const signature = { credentials: { password: "secret" } };

/** RGI-style SOP approval: Prepared -> Checked -> Approved for issue (CLAUDE.md, DOC plan §4). */
const sopApproval: WorkflowDefinitionInput = {
  key: "doc.revision",
  initial: "draft",
  states: [
    { key: "draft" },
    { key: "in_review" },
    { key: "pending_approval" },
    { key: "approved" },
    { key: "obsolete", final: true },
  ],
  transitions: [
    { action: "submit", from: ["draft"], to: "in_review", permission: "doc.revision.author", signature: { meaning: "Prepared" } },
    { action: "return", from: ["in_review", "pending_approval"], to: "draft", permission: "doc.revision.check", reasonRequired: true },
    {
      action: "check",
      from: ["in_review"],
      to: "pending_approval",
      permission: "doc.revision.check",
      sod: { notSameUserAs: ["submit"] },
      signature: { meaning: "Checked — reviewed for adequacy" },
    },
    {
      action: "approve",
      from: ["pending_approval"],
      to: "approved",
      permission: "doc.revision.approve",
      sod: { notSameUserAs: ["submit", "check"] },
      gates: ["doc.revision.approve"],
      signature: { meaning: "Approved for issue" },
      event: { type: "doc.revision.approved", version: 1 },
    },
    {
      action: "withdraw",
      from: ["draft", "in_review", "pending_approval", "approved"],
      to: "obsolete",
      permission: "doc.revision.approve",
      reasonRequired: true,
    },
  ],
};

interface Setup {
  tenantId: string;
  author: string;
  checker: string;
  approver: string;
  outsider: string;
  allRounder: string;
  gates: GateRegistry;
  gateOpen: { value: boolean };
}

async function setup(): Promise<Setup> {
  const tenantId = await createTenant(admin);
  const gateOpen = { value: true };
  const gates = new GateRegistry();
  gates.register("doc.revision.approve", {
    id: "kernel.test.training",
    plugin: "kernel",
    check: async () => (gateOpen.value ? { outcome: "pass" } : { outcome: "fail", reason: "2 users untrained" }),
  });
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "author", name: "Author", permissions: ["doc.revision.author"] });
    await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check"] });
    await defineRole(c, { key: "approver", name: "Approver", permissions: ["doc.revision.approve"] });
    await defineRole(c, {
      key: "all",
      name: "All",
      permissions: ["doc.revision.author", "doc.revision.check", "doc.revision.approve"],
    });
    const make = async (email: string, role?: string) => {
      const id = await createUser(c, { email, displayName: email });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return {
      author: await make("author@x.example", "author"),
      checker: await make("checker@x.example", "checker"),
      approver: await make("approver@x.example", "approver"),
      outsider: await make("outsider@x.example"),
      allRounder: await make("all@x.example", "all"),
    };
  });
  await withTenant(app, { tenantId }, (c) => publishWorkflowDefinition(c, sopApproval));
  return { tenantId, gates, gateOpen, ...users };
}

async function start(s: Setup, recordId = "rev-1") {
  return withTenant(app, { tenantId: s.tenantId }, (c) =>
    startWorkflow(c, { workflowKey: "doc.revision", recordType: "doc.revision", recordId }),
  );
}

function act(s: Setup, userId: string | undefined, input: TransitionInput) {
  return withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, (c) =>
    transition(c, { gates: s.gates, verifier }, input),
  );
}

async function toPendingApproval(s: Setup) {
  const inst = await start(s);
  await act(s, s.author, { instanceId: inst.id, action: "submit", signature, content: { v: 1 } });
  await act(s, s.checker, { instanceId: inst.id, action: "check", signature, content: { v: 1 } });
  return inst;
}

describe('@req("KER-REQ-150") definitions are validated, versioned, immutable data', () => {
  it("publishes consecutive versions and audits each publish", async () => {
    const tenantId = await createTenant(admin);
    const versions = await withTenant(app, { tenantId }, async (c) => [
      await publishWorkflowDefinition(c, sopApproval),
      await publishWorkflowDefinition(c, sopApproval),
    ]);
    expect(versions).toEqual([1, 2]);
    const { rows } = await admin.query(
      `SELECT record_id, record_version FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.workflow.published' ORDER BY seq`,
      [tenantId],
    );
    expect(rows).toEqual([
      { record_id: "doc.revision", record_version: 1 },
      { record_id: "doc.revision", record_version: 2 },
    ]);
  });

  it("rejects invalid definitions with the reason", () => {
    const base = sopApproval;
    const t0 = base.transitions[0]!;
    const cases: [WorkflowDefinitionInput, RegExp][] = [
      [{ ...base, key: "DocRevision" }, /key/],
      [{ ...base, initial: "nowhere" }, /initial state "nowhere" is not a state/],
      [{ ...base, initial: "obsolete" }, /initial state cannot be final/],
      [{ ...base, states: [...base.states, { key: "draft" }] }, /duplicate state "draft"/],
      [{ ...base, transitions: [...base.transitions, { ...t0 }] }, /duplicate action "submit"/],
      [{ ...base, transitions: [{ ...t0, to: "limbo" }] }, /unknown state "limbo"/],
      [{ ...base, transitions: [{ ...t0, from: ["limbo"] }] }, /unknown state "limbo"/],
      [{ ...base, transitions: [{ ...t0, from: ["obsolete"] }] }, /final state "obsolete" cannot have outgoing/],
      [{ ...base, transitions: [{ ...t0, sod: { notSameUserAs: ["nope"] } }] }, /unknown action "nope"/],
      [{ ...base, transitions: [{ ...t0, signature: { meaning: " " } }] }, /meaning/],
      [{ ...base, transitions: [{ ...t0, from: [] }] }, /from/],
    ];
    for (const [def, error] of cases) {
      expect(() => parseWorkflowDefinition(def)).toThrow(error);
    }
  });

  it("cannot be changed after publishing", async () => {
    const s = await setup();
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) => c.query(`UPDATE kernel.workflow_definition SET definition = '{}'`)),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('@req("KER-REQ-151") instances are pinned to their definition version', () => {
  it("starts in the initial state, one instance per record", async () => {
    const s = await setup();
    const inst = await start(s);
    expect(inst).toMatchObject({ workflowKey: "doc.revision", workflowVersion: 1, state: "draft", version: 1, recordId: "rev-1" });
    await expect(start(s)).rejects.toThrow(/already has a workflow/);
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) =>
        startWorkflow(c, { workflowKey: "no.such.workflow", recordType: "x", recordId: "1" }),
      ),
    ).rejects.toThrow(/unknown workflow "no.such.workflow"/);
  });

  it("keeps running instances on their version when a new version is published", async () => {
    const s = await setup();
    const old = await start(s, "old");
    const renamed: WorkflowDefinitionInput = {
      ...sopApproval,
      transitions: sopApproval.transitions.map((t) => ({
        ...(t.action === "submit" ? { ...t, action: "prepare" } : t),
        ...(t.sod ? { sod: { notSameUserAs: t.sod.notSameUserAs.map((a) => (a === "submit" ? "prepare" : a)) } } : {}),
      })),
    };
    await withTenant(app, { tenantId: s.tenantId }, (c) => publishWorkflowDefinition(c, renamed));
    const fresh = await start(s, "new");
    expect(fresh.workflowVersion).toBe(2);
    expect(await act(s, s.author, { instanceId: old.id, action: "submit", signature })).toMatchObject({ ok: true });
    expect(await act(s, s.author, { instanceId: fresh.id, action: "submit", signature })).toMatchObject({
      ok: false,
      code: "not_allowed",
    });
    expect(await act(s, s.author, { instanceId: fresh.id, action: "prepare", signature })).toMatchObject({ ok: true });
  });

  it("fails for an unknown instance", async () => {
    const s = await setup();
    await expect(
      act(s, s.author, { instanceId: "44444444-4444-4444-8444-444444444444", action: "submit" }),
    ).rejects.toThrow(/unknown workflow instance/);
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) => getWorkflowInstance(c, "44444444-4444-4444-8444-444444444444")),
    ).rejects.toThrow(/unknown workflow instance/);
  });
});

describe('@req("KER-REQ-152") allowed actions and closed records', () => {
  it("refuses actions not available in the current state, and any action once final", async () => {
    const s = await setup();
    const inst = await start(s);
    expect(await act(s, s.approver, { instanceId: inst.id, action: "approve", signature })).toMatchObject({
      ok: false,
      code: "not_allowed",
    });
    expect(await act(s, s.approver, { instanceId: inst.id, action: "teleport" })).toMatchObject({ ok: false, code: "not_allowed" });
    expect(
      await act(s, s.approver, { instanceId: inst.id, action: "withdraw", reason: "Replaced by SCM-009" }),
    ).toMatchObject({ ok: true, instance: { state: "obsolete" } });
    expect(await act(s, s.approver, { instanceId: inst.id, action: "withdraw", reason: "again" })).toMatchObject({
      ok: false,
      code: "closed",
    });
  });
});

describe('@req("KER-REQ-153") signed-in user with the permission', () => {
  it("refuses without a user, without the permission, and for a disabled user", async () => {
    const s = await setup();
    const inst = await start(s);
    expect(await act(s, undefined, { instanceId: inst.id, action: "submit", signature })).toMatchObject({ ok: false, code: "no_user" });
    expect(await act(s, s.outsider, { instanceId: inst.id, action: "submit", signature })).toMatchObject({
      ok: false,
      code: "permission_denied",
    });
    await withTenant(app, { tenantId: s.tenantId }, (c) => setUserStatus(c, { userId: s.author, status: "disabled", reason: "Left" }));
    expect(await act(s, s.author, { instanceId: inst.id, action: "submit", signature })).toMatchObject({
      ok: false,
      code: "permission_denied",
    });
  });
});

describe('@req("KER-REQ-154") segregation of duties', () => {
  it("stops the preparer from checking, and the checker from approving", async () => {
    const s = await setup();
    const inst = await start(s);
    await act(s, s.allRounder, { instanceId: inst.id, action: "submit", signature });
    expect(await act(s, s.allRounder, { instanceId: inst.id, action: "check", signature })).toMatchObject({
      ok: false,
      code: "sod_violation",
    });
    expect(await act(s, s.checker, { instanceId: inst.id, action: "check", signature })).toMatchObject({ ok: true });
    const res = await act(s, s.checker, { instanceId: inst.id, action: "approve", signature });
    // The checker lacks the approve permission; test SoD with the all-rounder who prepared it instead.
    expect(res).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, s.allRounder, { instanceId: inst.id, action: "approve", signature })).toMatchObject({
      ok: false,
      code: "sod_violation",
    });
    expect(await act(s, s.approver, { instanceId: inst.id, action: "approve", signature })).toMatchObject({ ok: true });
  });
});

describe('@req("KER-REQ-155") reasons', () => {
  it("requires a reason where the definition says so and stores it", async () => {
    const s = await setup();
    const inst = await start(s);
    await act(s, s.author, { instanceId: inst.id, action: "submit", signature });
    expect(await act(s, s.checker, { instanceId: inst.id, action: "return" })).toMatchObject({ ok: false, code: "reason_required" });
    expect(await act(s, s.checker, { instanceId: inst.id, action: "return", reason: "  " })).toMatchObject({
      ok: false,
      code: "reason_required",
    });
    expect(await act(s, s.checker, { instanceId: inst.id, action: "return", reason: "Step 7.2.3 duplicated" })).toMatchObject({
      ok: true,
      instance: { state: "draft" },
    });
    const { rows } = await admin.query(`SELECT action, reason FROM kernel.workflow_step WHERE instance_id = $1 ORDER BY seq`, [inst.id]);
    expect(rows).toEqual([
      { action: "submit", reason: null },
      { action: "return", reason: "Step 7.2.3 duplicated" },
    ]);
  });
});

describe('@req("KER-REQ-156") gates', () => {
  it("blocks on a failing gate, keeps the evaluation, and links a passing one to the step", async () => {
    const s = await setup();
    const inst = await toPendingApproval(s);
    s.gateOpen.value = false;
    const blocked = await act(s, s.approver, { instanceId: inst.id, action: "approve", signature, gateContext: { docId: "d1" } });
    expect(blocked).toMatchObject({ ok: false, code: "gate_failed" });
    if (blocked.ok) throw new Error("expected refusal");
    expect(blocked.gateResults?.[0]).toMatchObject({ gate: "doc.revision.approve", outcome: "fail" });
    const stored = await admin.query(`SELECT gate, outcome, context FROM kernel.gate_evaluation WHERE tenant_id = $1`, [s.tenantId]);
    expect(stored.rows).toEqual([
      {
        gate: "doc.revision.approve",
        outcome: "fail",
        context: { docId: "d1", instanceId: inst.id, recordType: "doc.revision", recordId: "rev-1", action: "approve" },
      },
    ]);
    expect((await withTenant(app, { tenantId: s.tenantId }, (c) => getWorkflowInstance(c, inst.id))).state).toBe("pending_approval");

    s.gateOpen.value = true;
    const ok = await act(s, s.approver, { instanceId: inst.id, action: "approve", signature });
    if (!ok.ok) throw new Error("expected success");
    const step = await admin.query(`SELECT gate_evaluation_ids FROM kernel.workflow_step WHERE instance_id = $1 AND action = 'approve'`, [inst.id]);
    expect(step.rows[0].gate_evaluation_ids).toEqual(ok.gateEvaluationIds);
    expect(ok.gateEvaluationIds).toHaveLength(1);
  });
});

describe('@req("KER-REQ-157") e-signatures', () => {
  it("requires a signature, refuses a rejected one, and signs with the defined meaning", async () => {
    const s = await setup();
    const inst = await start(s);
    expect(await act(s, s.author, { instanceId: inst.id, action: "submit" })).toMatchObject({ ok: false, code: "signature_required" });
    expect(
      await act(s, s.author, { instanceId: inst.id, action: "submit", signature: { credentials: { password: "bad" } } }),
    ).toMatchObject({ ok: false, code: "signature_rejected" });
    const content = { docNumber: "RGI-SOP-SCM-007", revision: 2 };
    const ok = await act(s, s.author, {
      instanceId: inst.id,
      action: "submit",
      signature: { credentials: { password: "secret" }, reason: "Ready for review" },
      content,
      recordVersion: 2,
    });
    if (!ok.ok) throw new Error("expected success");
    const { rows } = await admin.query(`SELECT * FROM kernel.signature WHERE id = $1`, [ok.signatureId]);
    expect(rows[0]).toMatchObject({
      user_id: s.author,
      meaning: "Prepared",
      reason: "Ready for review",
      record_type: "doc.revision",
      record_id: "rev-1",
      record_version: 2,
      content_hash: contentHash(content),
    });
  });

  it("signs a default content description when no content is given, and needs no signature where none is defined", async () => {
    const s = await setup();
    const inst = await start(s);
    const ok = await act(s, s.author, { instanceId: inst.id, action: "submit", signature });
    if (!ok.ok) throw new Error("expected success");
    const { rows } = await admin.query(`SELECT content_hash, record_version FROM kernel.signature WHERE id = $1`, [ok.signatureId]);
    expect(rows[0]).toEqual({
      content_hash: contentHash({ recordType: "doc.revision", recordId: "rev-1", action: "submit", to: "in_review" }),
      record_version: 1,
    });
    const back = await act(s, s.checker, { instanceId: inst.id, action: "return", reason: "x" });
    expect(back).toMatchObject({ ok: true, signatureId: null });
  });
});

describe('@req("KER-REQ-158") one atomic, fully recorded transition', () => {
  it("records steps, audit events and published events for the whole approval", async () => {
    const s = await setup();
    const inst = await toPendingApproval(s);
    const approved = await act(s, s.approver, { instanceId: inst.id, action: "approve", signature, reason: "OK" });
    expect(approved).toMatchObject({ ok: true, stepSeq: 3, instance: { state: "approved", version: 4 } });

    const steps = await admin.query(
      `SELECT seq, action, from_state, to_state, actor_user_id, signature_id IS NOT NULL AS signed, reason
       FROM kernel.workflow_step WHERE instance_id = $1 ORDER BY seq`,
      [inst.id],
    );
    expect(steps.rows).toEqual([
      { seq: 1, action: "submit", from_state: "draft", to_state: "in_review", actor_user_id: s.author, signed: true, reason: null },
      { seq: 2, action: "check", from_state: "in_review", to_state: "pending_approval", actor_user_id: s.checker, signed: true, reason: null },
      { seq: 3, action: "approve", from_state: "pending_approval", to_state: "approved", actor_user_id: s.approver, signed: true, reason: "OK" },
    ]);
    const audit = await admin.query(
      `SELECT before, after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.workflow.transitioned' ORDER BY seq`,
      [s.tenantId],
    );
    expect(audit.rows.map((r) => [r.before.state, r.after.state])).toEqual([
      ["draft", "in_review"],
      ["in_review", "pending_approval"],
      ["pending_approval", "approved"],
    ]);
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((r) => r.type).filter((t) => t !== "kernel.user.role_changed")).toEqual([
      "kernel.workflow.started",
      "kernel.workflow.transitioned",
      "kernel.workflow.transitioned",
      "kernel.workflow.transitioned",
      "doc.revision.approved",
    ]);
  });

  it("leaves nothing behind when the surrounding transaction fails", async () => {
    const s = await setup();
    const inst = await start(s);
    await expect(
      withTenant(app, { tenantId: s.tenantId, userId: s.author }, async (c) => {
        await transition(c, { gates: s.gates, verifier }, { instanceId: inst.id, action: "submit", signature });
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    const after = await withTenant(app, { tenantId: s.tenantId }, (c) => getWorkflowInstance(c, inst.id));
    expect(after).toMatchObject({ state: "draft", version: 1 });
    const steps = await admin.query(`SELECT 1 FROM kernel.workflow_step WHERE instance_id = $1`, [inst.id]);
    expect(steps.rows).toHaveLength(0);
  });
});

describe('@req("KER-REQ-159") concurrency', () => {
  it("refuses a stale expected version", async () => {
    const s = await setup();
    const inst = await start(s);
    await act(s, s.author, { instanceId: inst.id, action: "submit", signature, expectedVersion: 1 });
    expect(await act(s, s.checker, { instanceId: inst.id, action: "return", reason: "x", expectedVersion: 1 })).toMatchObject({
      ok: false,
      code: "stale_version",
    });
  });

  it("lets only one of two simultaneous identical actions succeed", async () => {
    const s = await setup();
    const inst = await start(s);
    const results = await Promise.all([
      act(s, s.author, { instanceId: inst.id, action: "submit", signature }),
      act(s, s.author, { instanceId: inst.id, action: "submit", signature }),
    ]);
    expect(results.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["not_allowed", "ok"]);
  });
});

describe('@req("KER-REQ-160") refusals change nothing and are audited', () => {
  it("writes kernel.workflow.refused with the code and keeps the state", async () => {
    const s = await setup();
    const inst = await start(s);
    const refused = await act(s, s.outsider, { instanceId: inst.id, action: "submit", signature });
    expect(refused).toMatchObject({ ok: false, code: "permission_denied", message: expect.stringContaining("doc.revision.author") });
    const { rows } = await admin.query(
      `SELECT actor_user_id, reason, record_id FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.workflow.refused'`,
      [s.tenantId],
    );
    expect(rows).toEqual([{ actor_user_id: s.outsider, reason: "permission_denied", record_id: inst.id }]);
    expect((await withTenant(app, { tenantId: s.tenantId }, (c) => getWorkflowInstance(c, inst.id))).state).toBe("draft");
  });
});

describe('@req("KER-REQ-161") history is permanent', () => {
  it("rejects changes to steps for the runtime role and the owner", async () => {
    const s = await setup();
    const inst = await start(s);
    await act(s, s.author, { instanceId: inst.id, action: "submit", signature });
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) => c.query(`UPDATE kernel.workflow_step SET reason = 'x'`)),
    ).rejects.toThrow(/permission denied/);
    await expect(admin.query(`DELETE FROM kernel.workflow_step WHERE instance_id = $1`, [inst.id])).rejects.toThrow(/append-only/);
  });
});

describe('@req("KER-REQ-162") an instance can start in a named state for migrated records', () => {
  it("starts in the given state with a reason, audited; unknown states and missing reasons are refused", async () => {
    const s = await setup();
    const inst = await withTenant(app, { tenantId: s.tenantId }, (c) =>
      startWorkflow(c, { workflowKey: "doc.revision", recordType: "doc.revision", recordId: "legacy-1", startAt: { state: "approved", reason: "Migrated legacy SOP" } }),
    );
    expect(inst.state).toBe("approved");
    const audit = await admin.query(`SELECT after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.workflow.started' AND record_id = $2`, [s.tenantId, inst.id]);
    expect(audit.rows[0].after).toMatchObject({ state: "approved", startedAt: "approved", reason: "Migrated legacy SOP" });
    // The definition still governs what happens next.
    expect(await act(s, s.author, { instanceId: inst.id, action: "submit", signature, content: {} })).toMatchObject({ ok: false });
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) =>
        startWorkflow(c, { workflowKey: "doc.revision", recordType: "doc.revision", recordId: "legacy-2", startAt: { state: "limbo", reason: "x" } }),
      ),
    ).rejects.toThrow(/unknown state "limbo"/);
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) =>
        startWorkflow(c, { workflowKey: "doc.revision", recordType: "doc.revision", recordId: "legacy-3", startAt: { state: "approved", reason: " " } }),
      ),
    ).rejects.toThrow(/reason/);
  });
});
