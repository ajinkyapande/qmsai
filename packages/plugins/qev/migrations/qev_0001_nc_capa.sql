-- qev_0001_nc_capa.sql — QEV part 1: nonconformance reports and CAPA (QEV-REQ-001..009).

CREATE SCHEMA qev;
REVOKE ALL ON SCHEMA qev FROM PUBLIC;
GRANT USAGE ON SCHEMA qev TO qms_app_role;

CREATE TABLE qev.settings (
  tenant_id                  uuid PRIMARY KEY REFERENCES platform.tenant (id),
  nc_scheme                  text NOT NULL,
  capa_scheme                text NOT NULL,
  effectiveness_delay_days   integer CHECK (effectiveness_delay_days >= 0)
);

CREATE TABLE qev.severity (
  tenant_id              uuid NOT NULL REFERENCES platform.tenant (id),
  code                   text NOT NULL,
  name                   text NOT NULL,
  disposition_permission text NOT NULL,
  capa_required          boolean NOT NULL,
  PRIMARY KEY (tenant_id, code)
);

CREATE TABLE qev.nc (
  tenant_id                 uuid NOT NULL REFERENCES platform.tenant (id),
  id                        uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number                    text NOT NULL,
  description               text NOT NULL,
  stage                     text NOT NULL CHECK (stage IN ('incoming', 'in_process', 'finished', 'post_delivery')),
  product                   text NOT NULL,
  lot_ref                   text,
  quantity                  text,
  department                text,
  severity_code             text NOT NULL,
  supplier_ref              text,
  raised_by                 uuid NOT NULL,
  status                    text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'evaluated', 'dispositioned', 'closed', 'cancelled')),
  workflow_instance_id      uuid NOT NULL,
  investigation_needed      boolean,
  investigation_note        text,
  external_party            text,
  customer_notification     text,
  field_action              text,
  disposition               text CHECK (disposition IN ('use_as_is', 'rework', 'reject', 'return_to_supplier')),
  disposition_justification text,
  rework_procedure          text,
  rework_verification       text,
  rework_passed             boolean,
  closed_at                 timestamptz,
  created_at                timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, severity_code) REFERENCES qev.severity (tenant_id, code)
);

CREATE TABLE qev.capa (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  kind                 text NOT NULL CHECK (kind IN ('corrective', 'preventive')),
  source_type          text NOT NULL CHECK (source_type IN ('nc', 'complaint', 'audit', 'data_analysis', 'other')),
  source_ref           text,
  nc_id                uuid REFERENCES qev.nc (id),
  problem              text NOT NULL,
  severity_code        text,
  department           text,
  owner_user_id        uuid NOT NULL,
  raised_by            uuid NOT NULL,
  status               text NOT NULL DEFAULT 'investigation'
                       CHECK (status IN ('investigation', 'plan_review', 'implementation', 'effectiveness', 'closure_review', 'closed', 'cancelled')),
  workflow_instance_id uuid NOT NULL,
  rca_method           text,
  root_cause           text,
  check_due            date,
  effectiveness_note   text,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, severity_code) REFERENCES qev.severity (tenant_id, code)
);

CREATE TABLE qev.capa_action (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  capa_id       uuid NOT NULL REFERENCES qev.capa (id),
  description   text NOT NULL,
  owner_user_id uuid NOT NULL,
  due_date      date NOT NULL,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  evidence      text,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (status = 'open' OR evidence IS NOT NULL)
);

-- Closed or cancelled NCRs and CAPAs (and the actions of a closed CAPA) cannot be changed (QEV-REQ-005, 008).
CREATE FUNCTION qev.final_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME = 'capa_action' THEN SELECT status INTO v_status FROM qev.capa WHERE id = OLD.capa_id;
  ELSE v_status := OLD.status;
  END IF;
  IF v_status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'a % record cannot be changed', v_status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nc_final BEFORE UPDATE ON qev.nc FOR EACH ROW EXECUTE FUNCTION qev.final_guard();
CREATE TRIGGER capa_final BEFORE UPDATE ON qev.capa FOR EACH ROW EXECUTE FUNCTION qev.final_guard();
CREATE TRIGGER capa_action_final BEFORE UPDATE ON qev.capa_action FOR EACH ROW EXECUTE FUNCTION qev.final_guard();

SELECT kernel.enable_tenant_rls('qev.settings');
SELECT kernel.enable_tenant_rls('qev.severity');
SELECT kernel.enable_tenant_rls('qev.nc');
SELECT kernel.enable_tenant_rls('qev.capa');
SELECT kernel.enable_tenant_rls('qev.capa_action');

GRANT SELECT, INSERT, UPDATE ON qev.settings, qev.severity, qev.nc, qev.capa, qev.capa_action TO qms_app_role;
