import type pg from "pg";

export interface MasterListEntry {
  documentId: string;
  docNumber: string;
  title: string;
  typeCode: string;
  department: string | null;
  status: "active" | "withdrawn";
  effective: { revisionId: string; revisionNo: number; effectiveDate: string; revisionDueDate: string | null } | null;
  open: { revisionId: string; revisionNo: number; status: string } | null;
}

/** Master document list of the current tenant (DOC-REQ-090, register part), ordered by document number. */
export async function listDocuments(client: pg.ClientBase): Promise<MasterListEntry[]> {
  const { rows } = await client.query<{
    id: string;
    doc_number: string;
    title: string;
    type_code: string;
    department: string | null;
    status: MasterListEntry["status"];
    effective: MasterListEntry["effective"];
    open: MasterListEntry["open"];
  }>(
    `SELECT d.id, d.doc_number, d.title, d.type_code, d.department, d.status,
       (SELECT jsonb_build_object('revisionId', r.id, 'revisionNo', r.revision_no,
                                  'effectiveDate', to_char(r.effective_date, 'YYYY-MM-DD'),
                                  'revisionDueDate', to_char(r.revision_due_date, 'YYYY-MM-DD'))
        FROM doc.revision r WHERE r.document_id = d.id AND r.status = 'effective') AS effective,
       (SELECT jsonb_build_object('revisionId', r.id, 'revisionNo', r.revision_no, 'status', r.status)
        FROM doc.revision r WHERE r.document_id = d.id AND r.status IN ('draft', 'in_review', 'pending_approval', 'approved')) AS open
     FROM doc.document d ORDER BY d.doc_number`,
  );
  return rows.map((r) => ({
    documentId: r.id,
    docNumber: r.doc_number,
    title: r.title,
    typeCode: r.type_code,
    department: r.department,
    status: r.status,
    effective: r.effective,
    open: r.open,
  }));
}
