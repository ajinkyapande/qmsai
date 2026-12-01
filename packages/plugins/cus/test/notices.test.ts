import { assignRole, createUser, defineNumberingScheme, defineRole, withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { actOnNotice, addRecipient, getNotice, listNotices, raiseNotice, recordAcknowledgement, recordAuthorityNotification, removeRecipient, type NoticeAction } from "../src/notices";
import { configureNotices } from "../src/setup";
import { customerHistory, listMyCustomerTasks } from "../src/tasks";
import { adminPool, appPool, as, setupTenant, verifier } from "./helpers";

const admin = adminPool();
const app = appPool();

/** CUS tenant plus a notice coordinator (raise) and a notice approver (approve); notices numbered AN-NNN. */
async function setup(options: { configure?: boolean } = {}) {
  const s = await setupTenant(app, admin);
  const extra = await withTenant(app, { tenantId: s.tenantId }, async (c) => {
    await defineRole(c, { key: "coordinator", name: "Notice coordinator", permissions: ["cus.notice.raise"] });
    await defineRole(c, { key: "authoriser", name: "Notice approver", permissions: ["cus.notice.approve"] });
    await defineNumberingScheme(c, { key: "an", pattern: "AN-{SEQ}", padding: 3 });
    const make = async (email: string, role: string) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return { coordinator: await make("coord@x.example", "coordinator"), authoriser: await make("head@x.example", "authoriser") };
  });
  if (options.configure !== false) await as(app, s, s.admin, (c) => configureNotices(c, { noticeScheme: "an" }));
  return { ...s, ...extra };
}
type S = Awaited<ReturnType<typeof setup>>;
const notice = { kind: "recall" as const, reason: "Seal failure on lot L2612", products: "Sterilization pouch 100x200", lots: ["L2612"], customerAction: "Quarantine and return affected pouches", complaintRef: "RGI-CMP-001" };
const act = (s: S, userId: string, noticeId: string, action: NoticeAction, extra: { reason?: string; issuedOn?: string; effectiveness?: string; password?: string; sig?: boolean } = {}) =>
  as(app, s, userId, (c) =>
    actOnNotice(c, { gates: s.gates, verifier }, {
      noticeId,
      action,
      ...(extra.sig === false ? {} : { signature: { credentials: { password: extra.password ?? "secret" } } }),
      ...(extra.reason ? { reason: extra.reason } : {}),
      ...(extra.issuedOn ? { issuedOn: extra.issuedOn } : {}),
      ...(extra.effectiveness ? { effectiveness: extra.effectiveness } : {}),
    }),
  );

describe('@req("CUS-REQ-010") @req("CUS-REQ-011") @req("CUS-REQ-012") @req("CUS-REQ-013") @req("CUS-REQ-014") advisory notice / recall', () => {
  it("raises, builds the distribution list, approves, issues, tracks acknowledgements and authorities, closes", async () => {
    const s = await setup();
    const { noticeId, number } = await as(app, s, s.coordinator, (c) => raiseNotice(c, notice));
    expect(number).toBe("AN-001");
    await expect(as(app, s, s.qa, (c) => raiseNotice(c, notice))).rejects.toThrow(/cus.notice.raise/);
    const notes = await admin.query(`SELECT user_id FROM kernel.notification WHERE tenant_id = $1 AND kind = 'cus.notice_raised'`, [s.tenantId]);
    expect(notes.rows.map((n) => n.user_id)).toEqual([s.authoriser]);
    expect(await act(s, s.authoriser, noticeId, "approve")).toMatchObject({ ok: false, message: "add at least one recipient to the distribution list" });
    await expect(as(app, s, s.coordinator, (c) => addRecipient(c, { noticeId, customer: " ", contact: "x" }))).rejects.toThrow(/customer and a contact/);
    const r1 = await as(app, s, s.coordinator, (c) => addRecipient(c, { noticeId, customer: "City Hospital", contact: "cssd@city.example", quantity: "200" }));
    const r2 = await as(app, s, s.coordinator, (c) => addRecipient(c, { noticeId, customer: "Rural Clinic", contact: "+91 99999" }));
    const r3 = await as(app, s, s.coordinator, (c) => addRecipient(c, { noticeId, customer: "Wrong entry", contact: "x" }));
    await as(app, s, s.coordinator, (c) => removeRecipient(c, { recipientId: r3 }));
    await expect(as(app, s, s.coordinator, (c) => removeRecipient(c, { recipientId: r3 }))).rejects.toThrow(/unknown recipient/);
    await expect(as(app, s, s.coordinator, (c) => recordAcknowledgement(c, { recipientId: r1, acknowledgedOn: "2026-12-02" }))).rejects.toThrow(/after the notice is issued/);
    await expect(as(app, s, s.coordinator, (c) => recordAuthorityNotification(c, { noticeId, authority: "CDSCO", notifiedOn: "2026-12-01", reference: "x" }))).rejects.toThrow(/once the notice is approved/);
    expect(await act(s, s.coordinator, noticeId, "approve")).toMatchObject({ ok: false, code: "permission_denied" });
    expect(await act(s, s.authoriser, noticeId, "approve", { password: "bad" })).toMatchObject({ ok: false });
    expect(await act(s, s.authoriser, noticeId, "approve")).toEqual({ ok: true, status: "approved" });
    await expect(as(app, s, s.coordinator, (c) => addRecipient(c, { noticeId, customer: "Late", contact: "x" }))).rejects.toThrow(/while the notice is a draft/);
    await expect(as(app, s, s.coordinator, (c) => removeRecipient(c, { recipientId: r2 }))).rejects.toThrow(/while the notice is a draft/);
    await expect(as(app, s, s.coordinator, (c) => recordAuthorityNotification(c, { noticeId, authority: " ", notifiedOn: "2026-12-01", reference: "x" }))).rejects.toThrow(/authority and its reference/);
    await as(app, s, s.coordinator, (c) => recordAuthorityNotification(c, { noticeId, authority: "CDSCO", notifiedOn: "2026-12-01", reference: "CDSCO/FSCA/12" }));
    expect(await act(s, s.authoriser, noticeId, "issue")).toMatchObject({ ok: false, message: /issue date/ });
    expect(await act(s, s.authoriser, noticeId, "issue", { issuedOn: "2026-12-01" })).toEqual({ ok: true, status: "issued" });
    await as(app, s, s.coordinator, (c) => recordAuthorityNotification(c, { noticeId, authority: "EU authorised representative", notifiedOn: "2026-12-02", reference: "AR-77" }));
    // Acknowledgements: date or justification, not both / neither.
    await expect(as(app, s, s.coordinator, (c) => recordAcknowledgement(c, { recipientId: r1 }))).rejects.toThrow(/either the acknowledgement date or a justification/);
    await expect(as(app, s, s.coordinator, (c) => recordAcknowledgement(c, { recipientId: r1, acknowledgedOn: "2026-12-03", justification: "x" }))).rejects.toThrow(/either/);
    await expect(as(app, s, s.coordinator, (c) => recordAcknowledgement(c, { recipientId: "00000000-0000-0000-0000-000000000000", acknowledgedOn: "2026-12-03" }))).rejects.toThrow(/unknown recipient/);
    await as(app, s, s.coordinator, (c) => recordAcknowledgement(c, { recipientId: r1, acknowledgedOn: "2026-12-03", response: "200 pouches quarantined, 150 returned" }));
    expect(await act(s, s.authoriser, noticeId, "close", { effectiveness: "x" })).toMatchObject({ ok: false, message: "1 recipient(s) have neither acknowledged nor been justified" });
    await as(app, s, s.coordinator, (c) => recordAcknowledgement(c, { recipientId: r2, justification: "Clinic closed; stock confirmed used before notice by distributor" }));
    expect(await act(s, s.authoriser, noticeId, "close")).toMatchObject({ ok: false, message: /effectiveness/ });
    expect(await act(s, s.authoriser, noticeId, "close", { effectiveness: "All affected stock traced; 150 of 200 returned, 50 used before notice" })).toEqual({ ok: true, status: "closed" });
    const n = await as(app, s, s.outsider, (c) => getNotice(c, noticeId));
    expect(n).toMatchObject({ status: "closed", issuedOn: "2026-12-01", lots: ["L2612"], complaintRef: "RGI-CMP-001" });
    expect(n.recipients.map((r) => [r.customer, r.acknowledgedOn, r.justification !== null])).toEqual([["City Hospital", "2026-12-03", false], ["Rural Clinic", null, true]]);
    expect(n.authorities.map((a) => a.authority)).toEqual(["CDSCO", "EU authorised representative"]);
    await expect(admin.query(`UPDATE cus.notice_recipient SET response = 'x' WHERE id = $1`, [r1])).rejects.toThrow(/closed notice cannot be changed/);
    await expect(admin.query(`DELETE FROM cus.notice_authority WHERE notice_id = $1`, [noticeId])).rejects.toThrow();
    const events = await admin.query(`SELECT type FROM kernel.outbox WHERE tenant_id = $1 AND type LIKE 'cus.notice.%' ORDER BY position`, [s.tenantId]);
    expect(events.rows.map((e) => e.type)).toEqual(["cus.notice.issued", "cus.notice.closed"]);
    const sigs = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2 ORDER BY signed_at`, [s.tenantId, noticeId]);
    expect(sigs.rows.map((x) => x.meaning)).toEqual(["Advisory notice approved", "Advisory notice issued", "Advisory notice closed"]);
    expect((await as(app, s, s.outsider, (c) => customerHistory(c, noticeId))).map((h) => h.action)).toEqual(expect.arrayContaining(["cus.notice.raised", "cus.notice.acknowledgement", "cus.notice.authority_notified"]));
    expect((await as(app, s, s.outsider, (c) => listNotices(c)))[0]).toMatchObject({ number: "AN-001", recipients: 2, acknowledged: 2, status: "closed" });
  });

  it("works without configuration only after setup, cancels drafts, lists tasks and keeps tenants apart", async () => {
    const bare = await setup({ configure: false });
    await expect(as(app, bare, bare.coordinator, (c) => raiseNotice(c, notice))).rejects.toThrow(/not configured/);
    await expect(as(app, bare, bare.admin, (c) => configureNotices(c, { noticeScheme: "nope" }))).rejects.toThrow(/unknown numbering scheme/);
    const s = await setup();
    const tasks = (userId: string) => as(app, s, userId, (c) => listMyCustomerTasks(c, userId));
    const { kind: _k, lots: _l, complaintRef: _c, ...minimal } = notice;
    const a = await as(app, s, s.coordinator, (c) => raiseNotice(c, { ...minimal, kind: "mock_recall" }));
    expect((await tasks(s.authoriser)).filter((t) => t.kind === "notice")).toEqual([]);
    await as(app, s, s.coordinator, (c) => addRecipient(c, { noticeId: a.noticeId, customer: "Test customer", contact: "x" }));
    expect((await tasks(s.authoriser)).filter((t) => t.kind === "notice").map((t) => t.task)).toEqual(["approve_notice"]);
    await act(s, s.authoriser, a.noticeId, "approve");
    expect((await tasks(s.authoriser)).filter((t) => t.kind === "notice").map((t) => t.task)).toEqual(["issue_notice"]);
    await act(s, s.authoriser, a.noticeId, "issue", { issuedOn: "2026-12-01" });
    expect((await tasks(s.coordinator)).filter((t) => t.kind === "notice").map((t) => t.task)).toEqual(["follow_up_notice"]);
    const b = await as(app, s, s.coordinator, (c) => raiseNotice(c, notice));
    expect(await act(s, s.authoriser, b.noticeId, "cancel", { sig: false })).toMatchObject({ ok: false, code: "reason_required" });
    expect(await act(s, s.authoriser, b.noticeId, "cancel", { reason: "Raised twice", sig: false })).toEqual({ ok: true, status: "cancelled" });
    expect((await as(app, s, s.outsider, (c) => listNotices(c))).map((x) => [x.number, x.status])).toEqual([[b.number, "cancelled"], [a.number, "issued"]]);
    await expect(as(app, s, s.outsider, (c) => getNotice(c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/unknown notice/);
    expect(await as(app, bare, bare.outsider, (c) => listNotices(c))).toEqual([]);
    await expect(as(app, bare, bare.coordinator, (c) => getNotice(c, a.noticeId))).rejects.toThrow(/unknown notice/);
  });
});
