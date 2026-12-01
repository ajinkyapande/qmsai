-- val_0001_validation.sql — VAL part 1: validated processes and software (VAL-REQ-001..008).

CREATE SCHEMA val;
REVOKE ALL ON SCHEMA val FROM PUBLIC;
GRANT USAGE ON SCHEMA val TO qms_app_role;

CREATE TABLE val.settings (
  tenant_id     uuid PRIMARY KEY REFERENCES platform.tenant (id),
  scheme        text NOT NULL,
  reminder_days integer[] NOT NULL
);

CREATE TABLE val.item (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  kind                 text NOT NULL CHECK (kind IN ('special_process', 'sterile_barrier', 'sterilization', 'software')),
  name                 text NOT NULL,
  description          text NOT NULL,
  owner_user_id        uuid NOT NULL,
  equipment            text[] NOT NULL DEFAULT '{}',
  parameters           jsonb NOT NULL DEFAULT '[]',
  interval_months      integer CHECK (interval_months >= 1),
  software_version     text,
  supplier             text,
  intended_use         text CHECK (intended_use IN ('qms', 'production', 'measurement')),
  risk_class           text,
  status               text NOT NULL DEFAULT 'not_validated' CHECK (status IN ('not_validated', 'validated', 'revalidation_required', 'retired')),
  cycle                integer NOT NULL DEFAULT 1,
  validated_at         timestamptz,
  revalidation_due     date,
  workflow_instance_id uuid NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  CHECK (kind <> 'software' OR (software_version IS NOT NULL AND intended_use IS NOT NULL AND risk_class IS NOT NULL))
);

CREATE TABLE val.stage (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  item_id      uuid NOT NULL REFERENCES val.item (id),
  cycle        integer NOT NULL,
  stage        text NOT NULL CHECK (stage IN ('iq', 'oq', 'pq', 'risk_assessment', 'software_test')),
  protocol_ref text NOT NULL,
  report_ref   text NOT NULL,
  performed_on date NOT NULL,
  passed       boolean NOT NULL,
  summary      text NOT NULL,
  recorded_by  uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER stage_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON val.stage FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE FUNCTION val.item_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'retired' THEN RAISE EXCEPTION 'a retired item cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER item_final BEFORE UPDATE ON val.item FOR EACH ROW EXECUTE FUNCTION val.item_guard();

SELECT kernel.enable_tenant_rls('val.settings');
SELECT kernel.enable_tenant_rls('val.item');
SELECT kernel.enable_tenant_rls('val.stage');

GRANT SELECT, INSERT, UPDATE ON val.settings, val.item TO qms_app_role;
GRANT SELECT, INSERT ON val.stage TO qms_app_role;
