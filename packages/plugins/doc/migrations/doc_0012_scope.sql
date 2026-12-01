-- doc_0012_scope.sql — QMS scope register, signed and versioned (DOC-REQ-072).

CREATE TABLE doc.qms_scope (
  tenant_id                  uuid NOT NULL REFERENCES platform.tenant (id),
  version                    integer NOT NULL CHECK (version >= 1),
  statement                  text NOT NULL,
  roles                      jsonb NOT NULL,   -- [{ jurisdiction, role }]
  clauses                    jsonb NOT NULL,   -- [{ clause, applicable, justification? }]
  quality_manual_document_id uuid REFERENCES doc.document (id),
  reason                     text NOT NULL,
  set_by                     uuid NOT NULL,
  signature_id               uuid NOT NULL REFERENCES kernel.signature (id),
  set_at                     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, version)
);
CREATE TRIGGER qms_scope_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON doc.qms_scope
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
SELECT kernel.enable_tenant_rls('doc.qms_scope');
GRANT SELECT, INSERT ON doc.qms_scope TO qms_app_role;
