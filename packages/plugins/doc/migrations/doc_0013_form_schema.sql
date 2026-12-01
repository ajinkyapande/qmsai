-- doc_0013_form_schema.sql — controlled form templates (DOC-REQ-071): the field schema of a form is part of its revision.
ALTER TABLE doc.revision ADD COLUMN form_schema jsonb;
