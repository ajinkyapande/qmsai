import { appendAuditEvent, completeDueItem, hasPermission, scheduleDueItem } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission, signedInUser } from "./permissions";

const KIND = "doc.external_check";
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const External = z.object({
  identifier: z.string().trim().min(1),
  title: z.string().trim().min(1),
  edition: z.string().trim().min(1),
  source: z.string().trim().min(1),
  ownerUserId: z.uuid(),
  distribution: z.string().trim(),
  checkIntervalMonths: z.number().int().min(1),
  lastChecked: Day,
});

/** Reminds the owner to look for a newer edition on the next check date. */
async function scheduleCheck(client: pg.ClientBase, id: string): Promise<void> {
  const { rows } = await client.query<{ identifier: string; owner_user_id: string; next: string }>(
    `SELECT identifier, owner_user_id, to_char(last_checked + make_interval(months => check_interval_months), 'YYYY-MM-DD') AS next
       FROM doc.external_document WHERE id = $1`,
    [id],
  );
  const e = (rows as [{ identifier: string; owner_user_id: string; next: string }])[0];
  await scheduleDueItem(client, {
    kind: KIND,
    recordType: "doc.external_document",
    recordId: id,
    title: `Check ${e.identifier} for a newer edition`,
    link: "/documents/external",
    dueAt: new Date(`${e.next}T00:00:00Z`),
    reminderDays: [30, 0],
    assigneeUserId: e.owner_user_id,
  });
}

/**
 * Registers an external-origin document (DOC-REQ-070): a standard or regulation the QMS relies on (e.g. ISO 11607-1),
 * with edition, source, owner, where it is used, and how often to check for a newer edition. Needs doc.admin. Audited.
 */
export async function registerExternalDocument(client: pg.ClientBase, input: z.input<typeof External>): Promise<string> {
  await requirePermission(client, "doc.admin");
  const e = External.parse(input);
  const owner = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [e.ownerUserId]);
  if (owner.rowCount === 0) throw new Error("the owner must be an active user");
  const dup = await client.query(`SELECT 1 FROM doc.external_document WHERE identifier = $1`, [e.identifier]);
  if ((dup.rowCount as number) > 0) throw new Error(`${e.identifier} is already registered`);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO doc.external_document (tenant_id, identifier, title, edition, source, owner_user_id, distribution, check_interval_months, last_checked)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [e.identifier, e.title, e.edition, e.source, e.ownerUserId, e.distribution, e.checkIntervalMonths, e.lastChecked],
  );
  const id = (rows as [{ id: string }])[0].id;
  await scheduleCheck(client, id);
  await appendAuditEvent(client, { action: "doc.external.registered", recordType: "doc.external_document", recordId: id, after: e });
  return id;
}

async function loadActive(client: pg.ClientBase, externalId: string): Promise<{ owner_user_id: string; edition: string }> {
  const { rows } = await client.query<{ owner_user_id: string; edition: string; status: string }>(
    `SELECT owner_user_id, edition, status FROM doc.external_document WHERE id = $1 FOR UPDATE`,
    [externalId],
  );
  const e = rows[0];
  if (e === undefined) throw new Error(`unknown external document ${externalId}`);
  if (e.status === "withdrawn") throw new Error("this external document is withdrawn");
  return e;
}

/**
 * Records a check for a newer edition (DOC-REQ-070): by the owner or a document controller. A newer edition updates the
 * register; the next check date and reminder move. Checks are kept permanently. Audited.
 */
export async function recordExternalCheck(
  client: pg.ClientBase,
  input: { externalId: string; checkedOn: string; outcome: "current" | "newer_edition"; newEdition?: string; note?: string },
): Promise<void> {
  const userId = await signedInUser(client, "doc.external.check");
  const e = await loadActive(client, input.externalId);
  if (e.owner_user_id !== userId && !(await hasPermission(client, userId, "doc.admin"))) {
    throw new Error("permission denied: only the owner or a document controller can record a check");
  }
  const checkedOn = Day.parse(input.checkedOn);
  const newEdition = input.newEdition?.trim() ?? "";
  if (input.outcome === "newer_edition" && newEdition === "") throw new Error("name the new edition");
  await client.query(
    `INSERT INTO doc.external_check (tenant_id, external_id, checked_on, outcome, new_edition, note, checked_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`,
    [input.externalId, checkedOn, input.outcome, input.outcome === "newer_edition" ? newEdition : null, input.note?.trim() || null, userId],
  );
  await client.query(`UPDATE doc.external_document SET last_checked = $2, edition = $3 WHERE id = $1`, [
    input.externalId,
    checkedOn,
    input.outcome === "newer_edition" ? newEdition : e.edition,
  ]);
  await completeDueItem(client, { kind: KIND, recordType: "doc.external_document", recordId: input.externalId, status: "done" });
  await scheduleCheck(client, input.externalId);
  await appendAuditEvent(client, {
    action: "doc.external.checked",
    recordType: "doc.external_document",
    recordId: input.externalId,
    before: { edition: e.edition },
    after: { checkedOn, outcome: input.outcome, edition: input.outcome === "newer_edition" ? newEdition : e.edition },
  });
}

/** Withdraws an entry that is no longer used; its reminders stop (DOC-REQ-070). Needs doc.admin. Audited. */
export async function withdrawExternalDocument(client: pg.ClientBase, input: { externalId: string; reason: string }): Promise<void> {
  await requirePermission(client, "doc.admin");
  if (input.reason.trim() === "") throw new Error("a reason is required");
  await loadActive(client, input.externalId);
  await client.query(`UPDATE doc.external_document SET status = 'withdrawn' WHERE id = $1`, [input.externalId]);
  await completeDueItem(client, { kind: KIND, recordType: "doc.external_document", recordId: input.externalId, status: "cancelled" });
  await appendAuditEvent(client, { action: "doc.external.withdrawn", recordType: "doc.external_document", recordId: input.externalId, reason: input.reason.trim() });
}

export interface ExternalDocument {
  id: string;
  identifier: string;
  title: string;
  edition: string;
  source: string;
  ownerName: string;
  distribution: string;
  checkIntervalMonths: number;
  lastChecked: string;
  nextCheckDue: string;
  overdue: boolean;
  status: "active" | "withdrawn";
}

/** The register, active entries first, by identifier (DOC-REQ-070). */
export async function listExternalDocuments(client: pg.ClientBase): Promise<ExternalDocument[]> {
  const { rows } = await client.query<ExternalDocument>(
    `SELECT e.id, e.identifier, e.title, e.edition, e.source, u.display_name AS "ownerName", e.distribution,
            e.check_interval_months AS "checkIntervalMonths", to_char(e.last_checked, 'YYYY-MM-DD') AS "lastChecked",
            to_char(e.last_checked + make_interval(months => e.check_interval_months), 'YYYY-MM-DD') AS "nextCheckDue",
            (e.status = 'active' AND e.last_checked + make_interval(months => e.check_interval_months) < current_date) AS overdue, e.status
       FROM doc.external_document e JOIN kernel.app_user u ON u.id = e.owner_user_id
      ORDER BY e.status, e.identifier`,
  );
  return rows;
}
