import { appendAuditEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Class = z.object({
  typeCode: z.string().min(1),
  anchor: z.enum(["effective", "superseded"]),
  periodYears: z.number().int().min(1),
});

/**
 * Recomputes keep-until dates from the latest retention class of each document type, for revisions that are no
 * longer current and not yet disposed (DOC-REQ-080, 081). Optionally limited to one revision.
 */
export async function applyRetention(client: pg.ClientBase, revisionId?: string): Promise<void> {
  await client.query(
    `UPDATE doc.revision r
        SET retain_until = (CASE rc.anchor WHEN 'effective' THEN coalesce(r.effective_date, r.ended_on) ELSE r.ended_on END)
                           + make_interval(years => rc.period_years)
       FROM doc.document d,
            LATERAL (SELECT anchor, period_years FROM doc.retention_class c WHERE c.type_code = d.type_code ORDER BY version DESC LIMIT 1) rc
      WHERE d.id = r.document_id AND r.ended_on IS NOT NULL AND r.disposed_at IS NULL AND ($1::uuid IS NULL OR r.id = $1)`,
    [revisionId ?? null],
  );
}

/** Internal: a revision stops being current (superseded, obsolete or withdrawn); its keep-until date is set. */
export async function endRevision(client: pg.ClientBase, revisionId: string): Promise<void> {
  await client.query(`UPDATE doc.revision SET ended_on = current_date WHERE id = $1 AND ended_on IS NULL`, [revisionId]);
  await applyRetention(client, revisionId);
}

/**
 * Sets the retention rule of a document type: keep each revision `periodYears` after its effective date or after it
 * stopped being current (DOC-REQ-080). Needs doc.admin and an e-signature with a reason. Every version is kept; existing
 * revisions are recomputed. Audited.
 */
export async function setRetentionClass(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: z.input<typeof Class> & { reason: string; credentials: Credentials },
): Promise<void> {
  const userId = await requirePermission(client, "doc.admin");
  const c = Class.parse(input);
  const reason = input.reason.trim();
  if (reason === "") throw new Error("a reason is required");
  const type = await client.query(`SELECT 1 FROM doc.document_type WHERE code = $1`, [c.typeCode]);
  if (type.rowCount === 0) throw new Error(`unknown document type ${c.typeCode}`);
  const v = await client.query<{ v: number }>(`SELECT coalesce(max(version), 0) + 1 AS v FROM doc.retention_class WHERE type_code = $1`, [c.typeCode]);
  const version = (v.rows as [{ v: number }])[0].v;
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Retention rule approved",
    reason,
    recordType: "doc.retention_class",
    recordId: c.typeCode,
    recordVersion: version,
    content: c,
  });
  if (!signed.ok) throw new Error(`e-signature rejected: ${signed.reason}`);
  await client.query(
    `INSERT INTO doc.retention_class (tenant_id, type_code, version, anchor, period_years, reason, set_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7)`,
    [c.typeCode, version, c.anchor, c.periodYears, reason, userId, signed.signatureId],
  );
  await applyRetention(client);
  await appendAuditEvent(client, { action: "doc.retention.set", recordType: "doc.retention_class", recordId: c.typeCode, recordVersion: version, after: c, reason });
}

/** The current retention rule of each document type (DOC-REQ-080). */
export async function retentionClasses(
  client: pg.ClientBase,
): Promise<{ typeCode: string; version: number; anchor: "effective" | "superseded"; periodYears: number; reason: string; setBy: string; setAt: Date }[]> {
  const { rows } = await client.query<{ typeCode: string; version: number; anchor: "effective" | "superseded"; periodYears: number; reason: string; setBy: string; setAt: Date }>(
    `SELECT DISTINCT ON (c.type_code) c.type_code AS "typeCode", c.version, c.anchor, c.period_years AS "periodYears", c.reason,
            u.display_name AS "setBy", c.set_at AS "setAt"
       FROM doc.retention_class c JOIN kernel.app_user u ON u.id = c.set_by
      ORDER BY c.type_code, c.version DESC`,
  );
  return rows;
}

/** Revisions that are no longer current and not disposed, with their keep-until date (DOC-REQ-081). */
export async function listRetention(
  client: pg.ClientBase,
): Promise<{ revisionId: string; docNumber: string; title: string; revisionNo: number; status: string; endedOn: string; retainUntil: string | null; dueForDisposition: boolean }[]> {
  await requirePermission(client, "doc.admin");
  const { rows } = await client.query<{ revisionId: string; docNumber: string; title: string; revisionNo: number; status: string; endedOn: string; retainUntil: string | null; dueForDisposition: boolean }>(
    `SELECT r.id AS "revisionId", d.doc_number AS "docNumber", d.title, r.revision_no AS "revisionNo", r.status,
            to_char(r.ended_on, 'YYYY-MM-DD') AS "endedOn", to_char(r.retain_until, 'YYYY-MM-DD') AS "retainUntil",
            coalesce(r.retain_until < current_date, false) AS "dueForDisposition"
       FROM doc.revision r JOIN doc.document d ON d.id = r.document_id
      WHERE r.ended_on IS NOT NULL AND r.disposed_at IS NULL
      ORDER BY r.retain_until NULLS LAST, d.doc_number, r.revision_no`,
  );
  return rows;
}

/**
 * Disposes of a revision after its retention period with a signed record (DOC-REQ-081). Needs doc.admin. The revision
 * is never deleted: it is marked disposed and can no longer be opened; the history and audit trail remain.
 */
export async function disposeRevision(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { revisionId: string; reason: string; credentials: Credentials },
): Promise<void> {
  const userId = await requirePermission(client, "doc.admin");
  const { rows } = await client.query<{ status: string; revision_no: number; ended_on: string | null; retain_until: string | null; disposed_at: Date | null; due: boolean }>(
    `SELECT status, revision_no, ended_on, to_char(retain_until, 'YYYY-MM-DD') AS retain_until, disposed_at, retain_until < current_date AS due
       FROM doc.revision WHERE id = $1 FOR UPDATE`,
    [input.revisionId],
  );
  const r = rows[0];
  if (r === undefined) throw new Error(`unknown revision ${input.revisionId}`);
  if (r.disposed_at !== null) throw new Error("this revision is already disposed");
  if (r.ended_on === null) throw new Error("this revision is current and cannot be disposed");
  if (r.retain_until === null) throw new Error("there is no retention rule for this document type yet; it is kept indefinitely");
  if (!r.due) throw new Error(`this revision must be kept until ${r.retain_until}`);
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Disposed",
    reason: input.reason,
    recordType: "doc.revision",
    recordId: input.revisionId,
    recordVersion: r.revision_no,
    content: { revisionId: input.revisionId, retainUntil: r.retain_until },
  });
  if (!signed.ok) throw new Error(`e-signature rejected: ${signed.reason}`);
  await client.query(
    `INSERT INTO doc.disposition (tenant_id, revision_id, reason, signature_id, disposed_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)`,
    [input.revisionId, input.reason, signed.signatureId, userId],
  );
  await client.query(`UPDATE doc.revision SET disposed_at = now() WHERE id = $1`, [input.revisionId]);
  await appendAuditEvent(client, { action: "doc.revision.disposed", recordType: "doc.revision", recordId: input.revisionId, recordVersion: r.revision_no, reason: input.reason });
}
