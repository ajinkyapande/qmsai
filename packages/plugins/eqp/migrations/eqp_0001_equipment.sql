-- eqp_0001_equipment.sql — EQP part 1: equipment register, calibration, maintenance, impact assessment (EQP-REQ-001..008).

CREATE SCHEMA eqp;
REVOKE ALL ON SCHEMA eqp FROM PUBLIC;
GRANT USAGE ON SCHEMA eqp TO qms_app_role;

CREATE TABLE eqp.settings (
  tenant_id     uuid PRIMARY KEY REFERENCES platform.tenant (id),
  scheme        text NOT NULL,
  reminder_days integer[] NOT NULL
);

CREATE TABLE eqp.equipment (
  tenant_id             uuid NOT NULL REFERENCES platform.tenant (id),
  id                    uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number                text NOT NULL,
  name                  text NOT NULL,
  kind                  text NOT NULL CHECK (kind IN ('process', 'measuring', 'utility', 'facility')),
  location              text NOT NULL,
  manufacturer          text,
  model                 text,
  serial                text,
  responsible_user_id   uuid NOT NULL,
  range                 text,
  accuracy              text,
  traceability          text,
  calibration_months    integer CHECK (calibration_months >= 1),
  maintenance_months    integer CHECK (maintenance_months >= 1),
  calibration_due       date,
  maintenance_due       date,
  status                text NOT NULL DEFAULT 'in_service' CHECK (status IN ('in_service', 'out_of_service', 'retired')),
  workflow_instance_id  uuid NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  CHECK (kind <> 'measuring' OR (range IS NOT NULL AND accuracy IS NOT NULL))
);

CREATE TABLE eqp.calibration (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  equipment_id    uuid NOT NULL REFERENCES eqp.equipment (id),
  performed_on    date NOT NULL,
  provider        text NOT NULL,
  certificate_ref text NOT NULL,
  as_found_ok     boolean NOT NULL,
  as_left         text NOT NULL,
  notes           text,
  recorded_by     uuid NOT NULL,
  signature_id    uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at     timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE eqp.maintenance (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  equipment_id  uuid NOT NULL REFERENCES eqp.equipment (id),
  kind          text NOT NULL CHECK (kind IN ('preventive', 'breakdown')),
  performed_on  date NOT NULL,
  description   text NOT NULL,
  root_cause    text,
  product_impact text,
  recorded_by   uuid NOT NULL,
  recorded_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (kind = 'preventive' OR (root_cause IS NOT NULL AND product_impact IS NOT NULL))
);

CREATE TABLE eqp.impact_assessment (
  tenant_id      uuid NOT NULL REFERENCES platform.tenant (id),
  id             uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  equipment_id   uuid NOT NULL REFERENCES eqp.equipment (id),
  calibration_id uuid REFERENCES eqp.calibration (id),
  trigger        text NOT NULL CHECK (trigger IN ('out_of_tolerance', 'overdue')),
  opened_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
  period_from    date,
  period_to      date,
  affected       text,
  conclusion     text,
  ncr_ref        text,
  assessed_by    uuid,
  signature_id   uuid REFERENCES kernel.signature (id),
  assessed_at    timestamptz,
  CHECK ((signature_id IS NULL) = (assessed_at IS NULL))
);

CREATE TRIGGER calibration_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON eqp.calibration FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER maintenance_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON eqp.maintenance FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

-- A signed impact assessment and a retired equipment record cannot be changed (one guard per table: PL/pgSQL resolves
-- record fields even in branches that do not run).
CREATE FUNCTION eqp.assessment_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signature_id IS NOT NULL THEN RAISE EXCEPTION 'a signed impact assessment cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION eqp.equipment_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'retired' THEN RAISE EXCEPTION 'retired equipment cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER impact_final BEFORE UPDATE ON eqp.impact_assessment FOR EACH ROW EXECUTE FUNCTION eqp.assessment_guard();
CREATE TRIGGER equipment_final BEFORE UPDATE ON eqp.equipment FOR EACH ROW EXECUTE FUNCTION eqp.equipment_guard();

SELECT kernel.enable_tenant_rls('eqp.settings');
SELECT kernel.enable_tenant_rls('eqp.equipment');
SELECT kernel.enable_tenant_rls('eqp.calibration');
SELECT kernel.enable_tenant_rls('eqp.maintenance');
SELECT kernel.enable_tenant_rls('eqp.impact_assessment');

GRANT SELECT, INSERT, UPDATE ON eqp.settings, eqp.equipment, eqp.impact_assessment TO qms_app_role;
GRANT SELECT, INSERT ON eqp.calibration, eqp.maintenance TO qms_app_role;
