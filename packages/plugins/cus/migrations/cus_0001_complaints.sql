-- cus_0001_complaints.sql — CUS part 1: complaints and regulatory reporting (CUS-REQ-001..007).

CREATE SCHEMA cus;
REVOKE ALL ON SCHEMA cus FROM PUBLIC;
GRANT USAGE ON SCHEMA cus TO qms_app_role;

CREATE TABLE cus.settings (
  tenant_id        uuid PRIMARY KEY REFERENCES platform.tenant (id),
  complaint_scheme text NOT NULL,
  report_scheme    text NOT NULL
);

CREATE TABLE cus.screening_question (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  key       text NOT NULL,
  text      text NOT NULL,
  position  integer NOT NULL,
  active    boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE cus.report_type (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  key           text NOT NULL,
  jurisdiction  text NOT NULL,
  name          text NOT NULL,
  deadline_days integer NOT NULL CHECK (deadline_days >= 0),
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE cus.complaint (
  tenant_id             uuid NOT NULL REFERENCES platform.tenant (id),
  id                    uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number                text NOT NULL,
  channel               text NOT NULL CHECK (channel IN ('email', 'phone', 'portal', 'distributor', 'visit', 'other')),
  customer              text NOT NULL,
  product               text NOT NULL,
  lot_ref               text,
  description           text NOT NULL,
  occurred_on           date,
  aware_on              date NOT NULL,
  logged_by             uuid NOT NULL,
  status                text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigated', 'closed', 'cancelled')),
  workflow_instance_id  uuid NOT NULL,
  investigated          boolean,
  investigation_note    text,
  rca_method            text,
  root_cause            text,
  external_party        text,
  capa_ref              text,
  screening             jsonb,
  reportable            boolean,
  reportability_rationale text,
  reportability_by      uuid,
  reportability_signature uuid REFERENCES kernel.signature (id),
  response_on           date,
  response_summary      text,
  closed_at             timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number)
);

CREATE TABLE cus.report (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  complaint_id         uuid NOT NULL REFERENCES cus.complaint (id),
  report_type_key      text NOT NULL,
  due_on               date NOT NULL,
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'acknowledged', 'closed')),
  workflow_instance_id uuid NOT NULL,
  submitted_on         date,
  authority_ref        text,
  proof                text,
  acknowledged_on      date,
  fsca                 text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, report_type_key) REFERENCES cus.report_type (tenant_id, key)
);

-- Closed or cancelled complaints and closed reports cannot be changed (CUS-REQ-005, 006).
CREATE FUNCTION cus.final_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'a % record cannot be changed', OLD.status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER complaint_final BEFORE UPDATE ON cus.complaint FOR EACH ROW EXECUTE FUNCTION cus.final_guard();
CREATE TRIGGER report_final BEFORE UPDATE ON cus.report FOR EACH ROW EXECUTE FUNCTION cus.final_guard();

SELECT kernel.enable_tenant_rls('cus.settings');
SELECT kernel.enable_tenant_rls('cus.screening_question');
SELECT kernel.enable_tenant_rls('cus.report_type');
SELECT kernel.enable_tenant_rls('cus.complaint');
SELECT kernel.enable_tenant_rls('cus.report');

GRANT SELECT, INSERT, UPDATE ON cus.settings, cus.screening_question, cus.report_type, cus.complaint, cus.report TO qms_app_role;
