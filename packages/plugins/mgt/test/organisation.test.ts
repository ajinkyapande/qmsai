import { assignRole, createUser, defineRole, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import {
  appointManagementRepresentative,
  approveOrganisation,
  definePosition,
  defineProcess,
  listCommunications,
  managementRepresentatives,
  organisation,
  organisationVersions,
  recordCommunication,
  setRaci,
} from "../src/organisation";
import { adminPool, appPool, as, secret, setupTenant, verifier } from "./helpers";

const admin = adminPool();
const app = appPool();

async function setup() {
  const s = await setupTenant(app, admin);
  const extra = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
    await defineRole(c, { key: "hr", name: "HR/Admin", permissions: ["mgt.org.manage", "mgt.comm.log"] });
    await defineRole(c, { key: "org_approver", name: "QA Head (org)", permissions: ["mgt.org.approve"] });
    await defineRole(c, { key: "top", name: "Top management", permissions: ["mgt.policy.approve"] });
    const make = async (email: string, role: string) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return { hr: await make("hr@x.example", "hr"), head: await make("head@x.example", "org_approver"), top: await make("ceo@x.example", "top") };
  });
  return { ...s, ...extra };
}

describe('@req("MGT-REQ-020") @req("MGT-REQ-021") positions and RACI', () => {
  it("keeps the org chart and RACI matrix, flags missing roles and refuses bad input", async () => {
    const s = await setup();
    const hr = <T,>(fn: Parameters<typeof as<T>>[3]) => as(app, s, s.hr, fn);
    await hr((c) => definePosition(c, { key: "md", title: "Managing Director" }));
    await hr((c) => definePosition(c, { key: "qa_head", title: "Head QA/QC", department: "QA", reportsTo: "md", roleKeys: ["qa_head"], holderIds: [s.qaHead] }));
    await hr((c) => definePosition(c, { key: "qa_exec", title: "QA Executive", department: "QA", reportsTo: "qa_head", roleKeys: ["qa"], holderIds: [s.qa, s.production] }));
    await expect(hr((c) => definePosition(c, { key: "md", title: "Managing Director", reportsTo: "qa_exec" }))).rejects.toThrow(/loop/);
    await expect(hr((c) => definePosition(c, { key: "x", title: "X", reportsTo: "ghost" }))).rejects.toThrow(/unknown position ghost/);
    await expect(hr((c) => definePosition(c, { key: "x", title: "X", roleKeys: ["ghost"] }))).rejects.toThrow(/unknown role ghost/);
    await expect(hr((c) => definePosition(c, { key: "x", title: "X", holderIds: ["00000000-0000-0000-0000-000000000000"] }))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.qa, (c) => definePosition(c, { key: "x", title: "X" }))).rejects.toThrow(/mgt.org.manage/);
    await hr((c) => defineProcess(c, { key: "change_control", name: "Change control" }));
    await expect(hr((c) => defineProcess(c, { key: "x", name: " " }))).rejects.toThrow(/name/);
    await hr((c) => setRaci(c, { processKey: "change_control", letters: { qa_head: "A", qa_exec: "R" } }));
    await hr((c) => setRaci(c, { processKey: "change_control", letters: { qa_head: "A", qa_exec: "R", md: "I" } }));
    await expect(hr((c) => setRaci(c, { processKey: "ghost", letters: {} }))).rejects.toThrow(/unknown process/);
    await expect(hr((c) => setRaci(c, { processKey: "change_control", letters: { ghost: "R" } }))).rejects.toThrow(/unknown position ghost/);
    const org = await as(app, s, s.outsider, (c) => organisation(c));
    expect(org.raci).toEqual({ change_control: { qa_head: "A", qa_exec: "R", md: "I" } });
    expect(org.processes).toEqual([{ key: "change_control", name: "Change control" }]);
    const qaExec = org.positions.find((p) => p.key === "qa_exec");
    expect(qaExec?.reportsTo).toBe("qa_head");
    // production holds the "production" role, not "qa": flagged.
    expect(qaExec?.holders.map((h) => [h.name, h.missingRoles])).toEqual([["qa", []], ["production", ["qa"]]]);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'mgt.raci%'`, [s.tenantId]);
    expect(audit.rowCount).toBe(2);
  });
});

describe('@req("MGT-REQ-022") @req("MGT-REQ-023") approval and Management Representative', () => {
  it("approves signed organisation versions and keeps the MR appointment history", async () => {
    const s = await setup();
    await as(app, s, s.hr, (c) => definePosition(c, { key: "md", title: "Managing Director" }));
    expect(await as(app, s, s.head, (c) => approveOrganisation(c, verifier, { reason: "Annual review", credentials: { password: "bad" } }))).toMatchObject({ ok: false });
    await expect(as(app, s, s.head, (c) => approveOrganisation(c, verifier, { reason: " ", credentials: secret }))).rejects.toThrow(/reason/);
    await expect(as(app, s, s.hr, (c) => approveOrganisation(c, verifier, { reason: "x", credentials: secret }))).rejects.toThrow(/mgt.org.approve/);
    expect(await as(app, s, s.head, (c) => approveOrganisation(c, verifier, { reason: "Annual review", credentials: secret }))).toEqual({ ok: true, version: 1 });
    await as(app, s, s.hr, (c) => definePosition(c, { key: "qa_head", title: "Head QA/QC", reportsTo: "md" }));
    expect(await as(app, s, s.head, (c) => approveOrganisation(c, verifier, { reason: "New QA position", credentials: secret }))).toEqual({ ok: true, version: 2 });
    const versions = await as(app, s, s.outsider, (c) => organisationVersions(c));
    expect(versions.map((v) => [v.version, v.reason, v.snapshot.positions.length])).toEqual([[2, "New QA position", 2], [1, "Annual review", 1]]);
    await expect(admin.query(`UPDATE mgt.org_version SET reason = 'x' WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();

    expect(await as(app, s, s.top, (c) => appointManagementRepresentative(c, verifier, { userId: s.qaHead, startDate: "2026-01-01", credentials: { password: "bad" } }))).toMatchObject({ ok: false });
    await as(app, s, s.top, (c) => appointManagementRepresentative(c, verifier, { userId: s.qaHead, startDate: "2026-01-01", credentials: secret }));
    await as(app, s, s.top, (c) => appointManagementRepresentative(c, verifier, { userId: s.qa, startDate: "2999-01-01", credentials: secret }));
    await expect(as(app, s, s.top, (c) => appointManagementRepresentative(c, verifier, { userId: "00000000-0000-0000-0000-000000000000", startDate: "2026-01-01", credentials: secret }))).rejects.toThrow(/active user/);
    await expect(as(app, s, s.hr, (c) => appointManagementRepresentative(c, verifier, { userId: s.qa, startDate: "2026-01-01", credentials: secret }))).rejects.toThrow(/mgt.policy.approve/);
    const mrs = await as(app, s, s.outsider, (c) => managementRepresentatives(c));
    expect(mrs.map((m) => [m.name, m.startDate, m.current])).toEqual([["qa", "2999-01-01", false], ["qahead", "2026-01-01", true]]);
  });
});

describe('@req("MGT-REQ-024") communication log', () => {
  it("records entries append-only, corrects them by a new entry, and keeps tenants apart", async () => {
    const s = await setup();
    const first = await as(app, s, s.hr, (c) =>
      recordCommunication(c, { occurredOn: "2027-01-10", kind: "meeting", subject: "Monthly OLT", participantIds: [s.qa, s.qaHead, s.qa], summary: "Objectives reviewed.", decisions: "Retrain line 2." }),
    );
    await expect(as(app, s, s.qa, (c) => recordCommunication(c, { occurredOn: "2027-01-10", kind: "notice", subject: "x", summary: "x" }))).rejects.toThrow(/mgt.comm.log/);
    await expect(as(app, s, s.hr, (c) => recordCommunication(c, { occurredOn: "2027-01-10", kind: "notice", subject: "x", summary: "x", correctsId: first }))).rejects.toThrow(/corrected entry and a reason/);
    await expect(as(app, s, s.hr, (c) => recordCommunication(c, { occurredOn: "2027-01-10", kind: "notice", subject: "x", summary: "x", correctsId: "00000000-0000-0000-0000-000000000000", correctionReason: "x" }))).rejects.toThrow(/unknown entry/);
    await expect(as(app, s, s.hr, (c) => recordCommunication(c, { occurredOn: "2027-01-10", kind: "notice", subject: "x", summary: "x", participantIds: ["00000000-0000-0000-0000-000000000000"] }))).rejects.toThrow(/unknown participant/);
    const fix = await as(app, s, s.hr, (c) =>
      recordCommunication(c, { occurredOn: "2027-01-10", kind: "meeting", subject: "Monthly OLT", summary: "Objectives reviewed; QO-02 red.", correctsId: first, correctionReason: "Minutes incomplete" }),
    );
    const log = await as(app, s, s.outsider, (c) => listCommunications(c));
    expect(log.map((e) => [e.id, e.correctsId, e.correctedById, e.participants])).toEqual([
      [fix, first, null, []],
      [first, null, fix, ["qa", "qahead"]],
    ]);
    await expect(as(app, s, undefined, (c) => listCommunications(c))).rejects.toThrow(/no signed-in user/);
    await expect(admin.query(`DELETE FROM mgt.communication WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();
    const other = await setup();
    expect(await as(app, other, other.outsider, (c) => listCommunications(c))).toEqual([]);
    expect((await as(app, other, other.outsider, (c) => organisation(c))).positions).toEqual([]);
  });
});
