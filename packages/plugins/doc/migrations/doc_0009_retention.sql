-- doc_0009_retention.sql — retention classes, keep-until dates and signed disposition (DOC-REQ-080, 081).

CREATE TABLE doc.retention_class (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  type_code    text NOT NULL,
  version      integer NOT NULL CHECK (version >= 1),
  anchor       text NOT NULL CHECK (anchor IN ('effective', 'superseded')),
  period_years integer NOT NULL CHECK (period_years >= 1),
  reason       text NOT NULL,
  set_by       uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  set_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, type_code, version),
  FOREIGN KEY (tenant_id, type_code) REFERENCES doc.document_type (tenant_id, code)
);
CREATE TRIGGER retention_class_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON doc.retention_class
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

ALTER TABLE doc.revision
  ADD COLUMN ended_on date,          -- when the revision stopped being current (superseded, obsolete, withdrawn)
  ADD COLUMN retain_until date,      -- NULL = keep indefinitely (no retention rule yet)
  ADD COLUMN disposed_at timestamptz;

CREATE TABLE doc.disposition (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  revision_id  uuid NOT NULL UNIQUE REFERENCES doc.revision (id),
  reason       text NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  disposed_by  uuid NOT NULL,
  disposed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER disposition_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON doc.disposition
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

-- DOC-REQ-081: revisions are never deleted; disposition is a signed record, not a DELETE.
CREATE FUNCTION doc.never_delete_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'revisions are never deleted; use a signed disposition after the retention period' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER revision_never_deleted BEFORE DELETE ON doc.revision FOR EACH ROW EXECUTE FUNCTION doc.never_delete_revision();

SELECT kernel.enable_tenant_rls('doc.retention_class');
SELECT kernel.enable_tenant_rls('doc.disposition');
GRANT SELECT, INSERT ON doc.retention_class, doc.disposition TO qms_app_role;
