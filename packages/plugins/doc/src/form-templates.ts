import { appendAuditEvent, parseFormSchema, type ControlledTemplateProvider, type FormSchemaInput } from "@qms/kernel";
import type pg from "pg";
import { getRevision } from "./documents";
import { requireDocPermission } from "./permissions";

/**
 * Sets the field schema of a draft form revision (DOC-REQ-071). The schema is validated by the kernel, bound into the
 * revision's signatures and frozen with it; a new revision starts from the previous schema. Audited.
 */
export async function setFormSchema(client: pg.ClientBase, input: { revisionId: string; schema: FormSchemaInput }): Promise<void> {
  const rev = await getRevision(client, input.revisionId, true);
  await requireDocPermission(client, "doc.revision.author", { typeCode: rev.typeCode, department: rev.department });
  // Only form types add a revision suffix to the number (DOC-REQ-003).
  if (rev.displayNumber === rev.docNumber) throw new Error("only forms have a field schema");
  if (rev.status !== "draft") throw new Error("only a draft revision can change its field schema");
  const schema = parseFormSchema(input.schema);
  await client.query(`UPDATE doc.revision SET form_schema = $2, lock_version = lock_version + 1 WHERE id = $1`, [rev.revisionId, JSON.stringify(schema)]);
  await appendAuditEvent(client, {
    action: "doc.revision.form_schema_set",
    recordType: "doc.revision",
    recordId: rev.revisionId,
    recordVersion: rev.revisionNo,
    before: rev.formSchema,
    after: schema,
  });
}

/**
 * DOC's implementation of the kernel port ControlledTemplateProvider (PLUGIN_CONTRACT §5, DOC-REQ-071): only the
 * effective revision of a form, with its schema, can be used for new records. The version is the revision number.
 */
export const docTemplateProvider: ControlledTemplateProvider = {
  async getEffectiveTemplate(client, formNumber) {
    const { rows } = await client.query<{ revision_no: number; form_schema: FormSchemaInput }>(
      `SELECT r.revision_no, r.form_schema FROM doc.revision r JOIN doc.document d ON d.id = r.document_id
        WHERE d.doc_number = $1 AND r.status = 'effective' AND r.form_schema IS NOT NULL`,
      [formNumber],
    );
    const r = rows[0];
    return r === undefined ? null : { formNumber, version: r.revision_no, schema: r.form_schema, controlled: true };
  },
};
