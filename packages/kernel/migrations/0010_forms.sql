-- 0010_forms.sql — form records on controlled templates; corrections are new versions (KER-REQ-190..194).

CREATE TABLE kernel.form_record (
  tenant_id        uuid NOT NULL REFERENCES platform.tenant (id),
  id               uuid NOT NULL,
  version          integer NOT NULL CHECK (version >= 1),
  form_number      text NOT NULL,
  template_version integer NOT NULL,
  controlled       boolean NOT NULL,
  schema           jsonb NOT NULL,
  data             jsonb NOT NULL,
  record_type      text NOT NULL,
  record_id        text NOT NULL,
  reason           text,
  created_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, version),
  CHECK (version = 1 OR reason IS NOT NULL)
);

SELECT kernel.enable_tenant_rls('kernel.form_record');

CREATE TRIGGER form_record_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON kernel.form_record
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

GRANT SELECT, INSERT ON kernel.form_record TO qms_app_role;
