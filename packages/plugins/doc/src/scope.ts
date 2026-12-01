import { appendAuditEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Scope = z.object({
  statement: z.string().trim().min(1),
  roles: z.array(z.object({ jurisdiction: z.string().trim().min(1), role: z.string().trim().min(1) })),
  clauses: z.array(
    z.object({ clause: z.string().regex(/^\d+(\.\d+)*$/, "clauses are numbers like 7.5.3"), applicable: z.boolean(), justification: z.string().trim().optional() }),
  ),
  qualityManualDocumentId: z.uuid().optional(),
});

/**
 * Sets the QMS scope register (DOC-REQ-072): scope statement, regulatory role per jurisdiction, and ISO 13485 clauses
 * marked applicable or not, each exclusion justified (4.2.2 a: only clauses 6, 7 and 8 may be excluded), linked to the
 * Quality Manual. Needs doc.admin and an e-signature; every version is kept. Audited.
 */
export async function setQmsScope(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: z.input<typeof Scope> & { reason: string; credentials: Credentials },
): Promise<number> {
  const userId = await requirePermission(client, "doc.admin");
  const s = Scope.parse(input);
  const seen = new Set<string>();
  for (const c of s.clauses) {
    if (seen.has(c.clause)) throw new Error(`clause ${c.clause} is listed twice`);
    seen.add(c.clause);
    if (!c.applicable && !c.justification) throw new Error(`clause ${c.clause} is excluded without a justification`);
    if (!c.applicable && !/^[678](\.|$)/.test(c.clause)) throw new Error(`clause ${c.clause} cannot be excluded: only clauses 6, 7 and 8 may be (ISO 13485 4.2.2 a)`);
  }
  if (s.qualityManualDocumentId !== undefined) {
    const qm = await client.query(`SELECT 1 FROM doc.document WHERE id = $1`, [s.qualityManualDocumentId]);
    if (qm.rowCount === 0) throw new Error("unknown document for the Quality Manual");
  }
  const v = await client.query<{ v: number }>(`SELECT coalesce(max(version), 0) + 1 AS v FROM doc.qms_scope`);
  const version = (v.rows as [{ v: number }])[0].v;
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "QMS scope approved",
    reason: input.reason,
    recordType: "doc.qms_scope",
    recordId: "scope",
    recordVersion: version,
    content: s,
  });
  if (!signed.ok) throw new Error(`e-signature rejected: ${signed.reason}`);
  await client.query(
    `INSERT INTO doc.qms_scope (tenant_id, version, statement, roles, clauses, quality_manual_document_id, reason, set_by, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8)`,
    [version, s.statement, JSON.stringify(s.roles), JSON.stringify(s.clauses), s.qualityManualDocumentId ?? null, input.reason, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "doc.qms_scope.set", recordType: "doc.qms_scope", recordId: "scope", recordVersion: version, after: s, reason: input.reason });
  return version;
}

export interface QmsScope {
  version: number;
  statement: string;
  roles: { jurisdiction: string; role: string }[];
  clauses: { clause: string; applicable: boolean; justification?: string }[];
  qualityManualDocNumber: string | null;
  reason: string;
  setBy: string;
  setAt: Date;
}

/** The current QMS scope (latest version), or null before the first one (DOC-REQ-072). */
export async function getQmsScope(client: pg.ClientBase): Promise<QmsScope | null> {
  const { rows } = await client.query<QmsScope>(
    `SELECT s.version, s.statement, s.roles, s.clauses, d.doc_number AS "qualityManualDocNumber", s.reason, u.display_name AS "setBy", s.set_at AS "setAt"
       FROM doc.qms_scope s JOIN kernel.app_user u ON u.id = s.set_by LEFT JOIN doc.document d ON d.id = s.quality_manual_document_id
      ORDER BY s.version DESC LIMIT 1`,
  );
  return rows[0] ?? null;
}
