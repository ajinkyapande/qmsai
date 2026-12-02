-- ddv_0001_design.sql — DDV part 1: design projects (DDV-REQ-001..012).

CREATE SCHEMA ddv;
REVOKE ALL ON SCHEMA ddv FROM PUBLIC;
GRANT USAGE ON SCHEMA ddv TO qms_app_role;

CREATE TABLE ddv.settings (
  tenant_id uuid PRIMARY KEY REFERENCES platform.tenant (id),
  scheme    text NOT NULL
);

CREATE TABLE ddv.project (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  name                 text NOT NULL,
  intended_use         text NOT NULL,
  manager_user_id      uuid NOT NULL,
  plan                 jsonb NOT NULL,
  risk_file_ref        text,
  status               text NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'development', 'completed', 'cancelled')),
  workflow_instance_id uuid NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number)
);

CREATE TABLE ddv.input (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES ddv.project (id),
  ref          text NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('functional', 'regulatory', 'standard', 'risk', 'earlier_design', 'other')),
  requirement  text NOT NULL,
  source       text NOT NULL,
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'superseded')),
  supersedes   uuid REFERENCES ddv.input (id),
  supersede_reason text,
  approved_by  uuid,
  signature_id uuid REFERENCES kernel.signature (id),
  created_by   uuid NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (project_id, ref)
);

CREATE TABLE ddv.output (
  tenant_id           uuid NOT NULL REFERENCES platform.tenant (id),
  id                  uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id          uuid NOT NULL REFERENCES ddv.project (id),
  ref                 text NOT NULL,
  description         text NOT NULL,
  document_ref        text NOT NULL,
  acceptance_criteria text NOT NULL,
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'superseded')),
  supersedes          uuid REFERENCES ddv.output (id),
  supersede_reason    text,
  approved_by         uuid,
  signature_id        uuid REFERENCES kernel.signature (id),
  created_by          uuid NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (project_id, ref)
);

CREATE TABLE ddv.output_input (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  output_id uuid NOT NULL REFERENCES ddv.output (id),
  input_id  uuid NOT NULL REFERENCES ddv.input (id),
  PRIMARY KEY (output_id, input_id)
);

CREATE TABLE ddv.review (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES ddv.project (id),
  stage        text NOT NULL,
  participants uuid[] NOT NULL,
  findings     text NOT NULL,
  decision     text NOT NULL CHECK (decision IN ('proceed', 'actions_required')),
  recorded_by  uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE ddv.verification (
  tenant_id        uuid NOT NULL REFERENCES platform.tenant (id),
  id               uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id       uuid NOT NULL REFERENCES ddv.project (id),
  input_id         uuid NOT NULL REFERENCES ddv.input (id),
  method           text NOT NULL,
  criteria         text NOT NULL,
  sample_rationale text NOT NULL,
  protocol_ref     text NOT NULL,
  report_ref       text NOT NULL,
  performed_on     date NOT NULL,
  passed           boolean NOT NULL,
  summary          text NOT NULL,
  recorded_by      uuid NOT NULL,
  signature_id     uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at      timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE ddv.validation (
  tenant_id              uuid NOT NULL REFERENCES platform.tenant (id),
  id                     uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id             uuid NOT NULL REFERENCES ddv.project (id),
  representative_product text NOT NULL,
  rationale              text NOT NULL,
  evaluation_ref         text,
  report_ref             text NOT NULL,
  performed_on           date NOT NULL,
  passed                 boolean NOT NULL,
  summary                text NOT NULL,
  recorded_by            uuid NOT NULL,
  signature_id           uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at            timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE ddv.transfer (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES ddv.project (id),
  item         text NOT NULL,
  passed       boolean NOT NULL,
  notes        text NOT NULL,
  recorded_by  uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE ddv.change (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id           uuid NOT NULL REFERENCES ddv.project (id),
  seq                  integer NOT NULL,
  description          text NOT NULL,
  significance         text NOT NULL,
  effect_delivered     text NOT NULL,
  effect_risk          text NOT NULL,
  needs_verification   boolean NOT NULL,
  needs_validation     boolean NOT NULL,
  change_ref           text,
  status               text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  decision_reason      text,
  decided_by           uuid,
  signature_id         uuid REFERENCES kernel.signature (id),
  proposed_by          uuid NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (project_id, seq)
);

CREATE TRIGGER review_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ddv.review FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER verification_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ddv.verification FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER validation_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ddv.validation FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER transfer_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ddv.transfer FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

-- DDV-REQ-003/004: an approved input or output may only become superseded; a superseded one never changes.
CREATE FUNCTION ddv.input_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'superseded' OR (OLD.status = 'approved' AND NEW.status <> 'superseded') THEN
    RAISE EXCEPTION 'an approved or superseded design input cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER input_final BEFORE UPDATE ON ddv.input FOR EACH ROW EXECUTE FUNCTION ddv.input_guard();

CREATE FUNCTION ddv.output_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'superseded' OR (OLD.status = 'approved' AND NEW.status <> 'superseded') THEN
    RAISE EXCEPTION 'an approved or superseded design output cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER output_final BEFORE UPDATE ON ddv.output FOR EACH ROW EXECUTE FUNCTION ddv.output_guard();

-- DDV-REQ-011: a completed or cancelled project keeps its status.
CREATE FUNCTION ddv.project_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('completed', 'cancelled') THEN RAISE EXCEPTION 'a completed or cancelled project cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER project_final BEFORE UPDATE ON ddv.project FOR EACH ROW EXECUTE FUNCTION ddv.project_guard();

SELECT kernel.enable_tenant_rls('ddv.settings');
SELECT kernel.enable_tenant_rls('ddv.project');
SELECT kernel.enable_tenant_rls('ddv.input');
SELECT kernel.enable_tenant_rls('ddv.output');
SELECT kernel.enable_tenant_rls('ddv.output_input');
SELECT kernel.enable_tenant_rls('ddv.review');
SELECT kernel.enable_tenant_rls('ddv.verification');
SELECT kernel.enable_tenant_rls('ddv.validation');
SELECT kernel.enable_tenant_rls('ddv.transfer');
SELECT kernel.enable_tenant_rls('ddv.change');

GRANT SELECT, INSERT, UPDATE ON ddv.settings, ddv.project, ddv.input, ddv.output, ddv.change TO qms_app_role;
GRANT SELECT, INSERT ON ddv.output_input, ddv.review, ddv.verification, ddv.validation, ddv.transfer TO qms_app_role;
