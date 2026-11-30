import { appendAuditEvent } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Rule = z.object({
  documentTypeCode: z.string().min(1),
  department: z.string().min(1),
  roleKeys: z.array(z.string().min(1)),
});

/**
 * Sets which roles must be trained on revisions of a document type in a department ("*" = every department)
 * (PEO-REQ-002). Replaces the roles of that rule; an empty list removes it. Needs peo.admin. Audited.
 */
export async function setMatrixRule(client: pg.ClientBase, input: z.input<typeof Rule>): Promise<void> {
  await requirePermission(client, "peo.admin");
  const r = Rule.parse(input);
  const before = await client.query<{ role_key: string }>(
    `SELECT role_key FROM peo.matrix_rule WHERE document_type_code = $1 AND department = $2 ORDER BY role_key`,
    [r.documentTypeCode, r.department],
  );
  await client.query(`DELETE FROM peo.matrix_rule WHERE document_type_code = $1 AND department = $2`, [r.documentTypeCode, r.department]);
  for (const role of r.roleKeys) {
    await client.query(
      `INSERT INTO peo.matrix_rule (tenant_id, document_type_code, department, role_key) VALUES (kernel.current_tenant_id(), $1, $2, $3)`,
      [r.documentTypeCode, r.department, role],
    );
  }
  await appendAuditEvent(client, {
    action: "peo.matrix.changed",
    recordType: "peo.matrix_rule",
    recordId: `${r.documentTypeCode}/${r.department}`,
    before: { roleKeys: before.rows.map((b) => b.role_key) },
    after: { roleKeys: r.roleKeys },
  });
}

/** Active users who must be trained on a revision of this type and department, per the matrix. */
export async function requiredTrainees(client: pg.ClientBase, typeCode: string, department: string | null): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT DISTINCT u.id FROM kernel.app_user u
       JOIN kernel.user_role ur ON ur.user_id = u.id
       JOIN peo.matrix_rule m ON m.role_key = ur.role_key AND m.document_type_code = $1 AND (m.department = '*' OR m.department = $2)
      WHERE u.status = 'active' ORDER BY u.id`,
    [typeCode, department],
  );
  return rows.map((r) => r.id);
}
