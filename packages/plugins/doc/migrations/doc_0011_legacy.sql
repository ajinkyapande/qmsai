-- doc_0011_legacy.sql — legacy import: migrated revisions and the signed import record (DOC-REQ-096, 097).

ALTER TABLE doc.revision DROP CONSTRAINT revision_change_type_check;
ALTER TABLE doc.revision ADD CONSTRAINT revision_change_type_check
  CHECK (change_type IN ('new', 'substantive', 'periodic_no_change', 'migrated'));

CREATE TABLE doc.import_record (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id     uuid NOT NULL REFERENCES doc.document (id),
  revision_id     uuid NOT NULL UNIQUE REFERENCES doc.revision (id),
  accepted_issues jsonb NOT NULL,      -- data-quality issues accepted, each with its reason (DOC-REQ-097)
  reason          text NOT NULL,       -- how legacy approval is evidenced (Q-047)
  legacy_file_id  uuid,                -- the signed legacy copy, if any
  signature_id    uuid NOT NULL REFERENCES kernel.signature (id),
  imported_by     uuid NOT NULL,
  imported_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER import_record_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON doc.import_record
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

SELECT kernel.enable_tenant_rls('doc.import_record');
GRANT SELECT, INSERT ON doc.import_record TO qms_app_role;
