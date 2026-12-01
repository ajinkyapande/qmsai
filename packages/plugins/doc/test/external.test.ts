import { withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { listExternalDocuments, recordExternalCheck, registerExternalDocument, withdrawExternalDocument } from "../src/external";
import { adminPool, appPool, setupTenant, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);

const iso11607 = (ownerUserId: string) => ({
  identifier: "ISO 11607-1",
  title: "Packaging for terminally sterilized medical devices — Part 1",
  edition: "2019",
  source: "ISO",
  ownerUserId,
  distribution: "QA, Production (reels and pouches)",
  checkIntervalMonths: 12,
  lastChecked: "2026-01-15",
});

const due = async (s: DocSetup) =>
  (
    await admin.query(
      `SELECT assignee_user_id, status, to_char(due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS due, title FROM kernel.due_item WHERE tenant_id = $1 AND kind = 'doc.external_check' ORDER BY created_at`,
      [s.tenantId],
    )
  ).rows;

describe('@req("DOC-REQ-070") register of external-origin documents', () => {
  it("registers standards with owner and check interval, schedules the next check, and records checks", async () => {
    const s = await setupTenant(app, admin);
    const id = await as(s, s.docAdmin, (c) => registerExternalDocument(c, iso11607(s.checker)));
    let list = await as(s, s.outsider, (c) => listExternalDocuments(c));
    expect(list).toEqual([
      expect.objectContaining({ id, identifier: "ISO 11607-1", edition: "2019", ownerName: "checker@x.example", lastChecked: "2026-01-15", nextCheckDue: "2027-01-15", status: "active", overdue: false }),
    ]);
    expect(await due(s)).toEqual([{ assignee_user_id: s.checker, status: "open", due: "2027-01-15", title: "Check ISO 11607-1 for a newer edition" }]);

    // The owner finds a newer edition: edition and dates move, the check is logged, the reminder moves.
    await as(s, s.checker, (c) => recordExternalCheck(c, { externalId: id, checkedOn: "2026-11-30", outcome: "newer_edition", newEdition: "2025", note: "Amendment 1 included" }));
    list = await as(s, s.outsider, (c) => listExternalDocuments(c));
    expect(list[0]).toMatchObject({ edition: "2025", lastChecked: "2026-11-30", nextCheckDue: "2027-11-30" });
    expect((await due(s)).map((d) => [d.status, d.due])).toEqual([["done", "2027-01-15"], ["open", "2027-11-30"]]);
    await as(s, s.docAdmin, (c) => recordExternalCheck(c, { externalId: id, checkedOn: "2026-12-01", outcome: "current" }));
    const checks = await admin.query(`SELECT outcome, new_edition, note FROM doc.external_check WHERE tenant_id = $1 ORDER BY checked_on`, [s.tenantId]);
    expect(checks.rows).toEqual([
      { outcome: "newer_edition", new_edition: "2025", note: "Amendment 1 included" },
      { outcome: "current", new_edition: null, note: null },
    ]);
    await expect(admin.query(`DELETE FROM doc.external_check WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow();

    // Withdrawing ends the reminders.
    await as(s, s.docAdmin, (c) => withdrawExternalDocument(c, { externalId: id, reason: "Replaced by EN ISO 11607-1" }));
    expect((await as(s, s.outsider, (c) => listExternalDocuments(c)))[0]?.status).toBe("withdrawn");
    expect((await due(s)).every((d) => d.status !== "open")).toBe(true);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND record_type = 'doc.external_document' ORDER BY seq`, [s.tenantId]);
    expect(audit.rows.map((r) => r.action)).toEqual(["doc.external.registered", "doc.external.checked", "doc.external.checked", "doc.external.withdrawn"]);
  });

  it("shows overdue checks and refuses duplicates, bad input, other people and withdrawn entries", async () => {
    const s = await setupTenant(app, admin);
    const id = await as(s, s.docAdmin, (c) => registerExternalDocument(c, { ...iso11607(s.checker), lastChecked: "2020-01-01" }));
    expect((await as(s, s.outsider, (c) => listExternalDocuments(c)))[0]?.overdue).toBe(true);
    await expect(as(s, s.docAdmin, (c) => registerExternalDocument(c, iso11607(s.checker)))).rejects.toThrow(/already registered/);
    await expect(as(s, s.author, (c) => registerExternalDocument(c, { ...iso11607(s.checker), identifier: "EN 868-5" }))).rejects.toThrow(/doc.admin/);
    await expect(as(s, s.docAdmin, (c) => registerExternalDocument(c, { ...iso11607(s.checker), identifier: "EN 868-5", checkIntervalMonths: 0 }))).rejects.toThrow();
    await expect(as(s, s.docAdmin, (c) => registerExternalDocument(c, { ...iso11607("00000000-0000-0000-0000-000000000000"), identifier: "EN 868-5" }))).rejects.toThrow(/active user/);
    await expect(as(s, s.author, (c) => recordExternalCheck(c, { externalId: id, checkedOn: "2026-12-01", outcome: "current" }))).rejects.toThrow(/owner or a document controller/);
    await expect(as(s, s.checker, (c) => recordExternalCheck(c, { externalId: id, checkedOn: "2026-12-01", outcome: "newer_edition" }))).rejects.toThrow(/new edition/);
    await expect(as(s, s.checker, (c) => recordExternalCheck(c, { externalId: "00000000-0000-0000-0000-000000000000", checkedOn: "2026-12-01", outcome: "current" }))).rejects.toThrow(/unknown external document/);
    await expect(as(s, s.author, (c) => withdrawExternalDocument(c, { externalId: id, reason: "x" }))).rejects.toThrow(/doc.admin/);
    await expect(as(s, s.docAdmin, (c) => withdrawExternalDocument(c, { externalId: id, reason: " " }))).rejects.toThrow(/reason/);
    await as(s, s.docAdmin, (c) => withdrawExternalDocument(c, { externalId: id, reason: "Not used" }));
    await expect(as(s, s.checker, (c) => recordExternalCheck(c, { externalId: id, checkedOn: "2026-12-01", outcome: "current" }))).rejects.toThrow(/withdrawn/);
    await expect(as(s, s.docAdmin, (c) => withdrawExternalDocument(c, { externalId: id, reason: "again" }))).rejects.toThrow(/withdrawn/);
  });
});
