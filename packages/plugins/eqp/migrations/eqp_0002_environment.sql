-- eqp_0002_environment.sql — EQP part 2: environment monitoring, excursions, entry checks (EQP-REQ-010..015).

CREATE TABLE eqp.area (
  tenant_id      uuid NOT NULL REFERENCES platform.tenant (id),
  key            text NOT NULL,
  name           text NOT NULL,
  classification text,
  checklist      text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE eqp.parameter (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  key         text NOT NULL,
  area_key    text NOT NULL,
  name        text NOT NULL,
  unit        text NOT NULL DEFAULT '',
  alert_low   numeric,
  alert_high  numeric,
  action_low  numeric,
  action_high numeric,
  PRIMARY KEY (tenant_id, key),
  FOREIGN KEY (tenant_id, area_key) REFERENCES eqp.area (tenant_id, key)
);

CREATE TABLE eqp.reading (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  parameter_key text NOT NULL,
  value         numeric NOT NULL,
  taken_at      timestamptz NOT NULL,
  rating        text NOT NULL CHECK (rating IN ('ok', 'alert', 'action')),
  source_ref    text,
  corrects_id   uuid REFERENCES eqp.reading (id),
  reason        text,
  recorded_by   uuid NOT NULL,
  recorded_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id, parameter_key) REFERENCES eqp.parameter (tenant_id, key),
  CHECK ((corrects_id IS NULL) = (reason IS NULL))
);
CREATE INDEX reading_parameter_time ON eqp.reading (parameter_key, taken_at);

CREATE TABLE eqp.excursion (
  tenant_id      uuid NOT NULL REFERENCES platform.tenant (id),
  id             uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  reading_id     uuid NOT NULL REFERENCES eqp.reading (id),
  level          text NOT NULL CHECK (level IN ('alert', 'action')),
  opened_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
  impact         text,
  affected_batches text,
  actions        text,
  ncr_ref        text,
  disposed_by    uuid,
  signature_id   uuid REFERENCES kernel.signature (id),
  disposed_at    timestamptz,
  CHECK ((signature_id IS NULL) = (disposed_at IS NULL))
);

CREATE TABLE eqp.entry_check (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  area_key    text NOT NULL,
  person      text NOT NULL,
  answers     jsonb NOT NULL,
  admitted    boolean NOT NULL,
  recorded_by uuid NOT NULL,
  checked_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id, area_key) REFERENCES eqp.area (tenant_id, key)
);

CREATE TRIGGER reading_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON eqp.reading FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER entry_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON eqp.entry_check FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE FUNCTION eqp.excursion_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signature_id IS NOT NULL THEN RAISE EXCEPTION 'a disposed excursion cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER excursion_final BEFORE UPDATE ON eqp.excursion FOR EACH ROW EXECUTE FUNCTION eqp.excursion_guard();

SELECT kernel.enable_tenant_rls('eqp.area');
SELECT kernel.enable_tenant_rls('eqp.parameter');
SELECT kernel.enable_tenant_rls('eqp.reading');
SELECT kernel.enable_tenant_rls('eqp.excursion');
SELECT kernel.enable_tenant_rls('eqp.entry_check');

GRANT SELECT, INSERT, UPDATE ON eqp.area, eqp.parameter, eqp.excursion TO qms_app_role;
GRANT SELECT, INSERT ON eqp.reading, eqp.entry_check TO qms_app_role;
