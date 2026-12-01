-- doc_0008_forms.sql — form templates numbered from their parent document (DOC-REQ-003).

ALTER TABLE doc.document_type ADD COLUMN form_numbering boolean NOT NULL DEFAULT false;
ALTER TABLE doc.document ADD COLUMN parent_document_id uuid REFERENCES doc.document (id);
CREATE UNIQUE INDEX document_form_number ON doc.document (parent_document_id, doc_number) WHERE parent_document_id IS NOT NULL;
