-- doc_0007_external.sql — register of external-origin documents (DOC-REQ-070).

CREATE TABLE doc.external_document (
  tenant_id             uuid NOT NULL REFERENCES platform.tenant (id),
  id                    uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  identifier            text NOT NULL,
  title                 text NOT NULL,
  edition               text NOT NULL,
  source                text NOT NULL,
  owner_user_id         uuid NOT NULL,
  distribution          text NOT NULL DEFAULT '',
  check_interval_months integer NOT NULL CHECK (check_interval_months >= 1),
  last_checked          date NOT NULL,
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, identifier),
  FOREIGN KEY (tenant_id, owner_user_id) REFERENCES kernel.app_user (tenant_id, id)
);

CREATE TABLE doc.external_check (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  external_id uuid NOT NULL REFERENCES doc.external_document (id),
  checked_on  date NOT NULL,
  outcome     text NOT NULL CHECK (outcome IN ('current', 'newer_edition')),
  new_edition text,
  note        text,
  checked_by  uuid NOT NULL,
  CHECK (outcome = 'current' OR new_edition IS NOT NULL)
);
CREATE TRIGGER external_check_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON doc.external_check
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

SELECT kernel.enable_tenant_rls('doc.external_document');
SELECT kernel.enable_tenant_rls('doc.external_check');
GRANT SELECT, INSERT, UPDATE ON doc.external_document TO qms_app_role;
GRANT SELECT, INSERT ON doc.external_check TO qms_app_role;
