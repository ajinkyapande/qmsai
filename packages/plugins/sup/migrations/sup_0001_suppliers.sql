-- sup_0001_suppliers.sql — SUP part 1: classes, scopes, suppliers, approvals, agreements, evaluations (SUP-REQ-001..008).

CREATE SCHEMA sup;
REVOKE ALL ON SCHEMA sup FROM PUBLIC;
GRANT USAGE ON SCHEMA sup TO qms_app_role;

CREATE TABLE sup.supplier_class (
  tenant_id                uuid NOT NULL REFERENCES platform.tenant (id),
  code                     text NOT NULL,
  name                     text NOT NULL,
  agreement_required       boolean NOT NULL,
  evaluation_interval_months integer CHECK (evaluation_interval_months >= 1),
  agreement_review_months  integer CHECK (agreement_review_months >= 1),
  PRIMARY KEY (tenant_id, code)
);

CREATE TABLE sup.scope (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  key        text NOT NULL,
  name       text NOT NULL,
  outsourced boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE sup.criterion (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  key       text NOT NULL,
  name      text NOT NULL,
  weight    numeric NOT NULL CHECK (weight > 0),
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE sup.evaluation_settings (
  tenant_id       uuid PRIMARY KEY REFERENCES platform.tenant (id),
  acceptable_min  numeric CHECK (acceptable_min BETWEEN 0 AND 100),
  conditional_min numeric CHECK (conditional_min BETWEEN 0 AND 100),
  CHECK ((acceptable_min IS NULL) = (conditional_min IS NULL)),
  CHECK (conditional_min <= acceptable_min)
);

CREATE TABLE sup.supplier (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name            text NOT NULL,
  erp_code        text,
  contact         text NOT NULL DEFAULT '',
  class_code      text,
  class_rationale text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, erp_code),
  FOREIGN KEY (tenant_id, class_code) REFERENCES sup.supplier_class (tenant_id, code),
  CHECK ((class_code IS NULL) = (class_rationale IS NULL))
);

CREATE TABLE sup.approval (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id          uuid NOT NULL REFERENCES sup.supplier (id),
  scope_key            text NOT NULL,
  status               text NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'approved', 'conditional', 'suspended', 'disqualified', 'discontinued')),
  workflow_instance_id uuid NOT NULL,
  approved_at          timestamptz,
  UNIQUE (supplier_id, scope_key),
  FOREIGN KEY (tenant_id, scope_key) REFERENCES sup.scope (tenant_id, key)
);

CREATE TABLE sup.agreement (
  tenant_id          uuid NOT NULL REFERENCES platform.tenant (id),
  id                 uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id        uuid NOT NULL REFERENCES sup.supplier (id),
  title              text NOT NULL,
  reference          text NOT NULL,
  scope_keys         text[] NOT NULL,
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'effective', 'terminated')),
  effective_date     date,
  review_due         date,
  terminated_reason  text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sup.evaluation (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id   uuid NOT NULL REFERENCES sup.supplier (id),
  period        text NOT NULL,
  scores        jsonb NOT NULL,
  total         numeric NOT NULL,
  outcome       text NOT NULL CHECK (outcome IN ('acceptable', 'conditional', 'unacceptable')),
  comments      text,
  evaluated_by  uuid NOT NULL,
  signature_id  uuid NOT NULL REFERENCES kernel.signature (id),
  evaluated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TRIGGER evaluation_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON sup.evaluation FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

-- A terminated agreement and a final approval cannot be changed (SUP-REQ-003, 005).
CREATE FUNCTION sup.final_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_TABLE_NAME = 'agreement' AND OLD.status = 'terminated')
     OR (TG_TABLE_NAME = 'approval' AND OLD.status IN ('disqualified', 'discontinued')) THEN
    RAISE EXCEPTION 'a % % cannot be changed', OLD.status, TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER agreement_final BEFORE UPDATE ON sup.agreement FOR EACH ROW EXECUTE FUNCTION sup.final_guard();
CREATE TRIGGER approval_final BEFORE UPDATE ON sup.approval FOR EACH ROW EXECUTE FUNCTION sup.final_guard();

SELECT kernel.enable_tenant_rls('sup.supplier_class');
SELECT kernel.enable_tenant_rls('sup.scope');
SELECT kernel.enable_tenant_rls('sup.criterion');
SELECT kernel.enable_tenant_rls('sup.evaluation_settings');
SELECT kernel.enable_tenant_rls('sup.supplier');
SELECT kernel.enable_tenant_rls('sup.approval');
SELECT kernel.enable_tenant_rls('sup.agreement');
SELECT kernel.enable_tenant_rls('sup.evaluation');

GRANT SELECT, INSERT, UPDATE ON sup.supplier_class, sup.scope, sup.criterion, sup.evaluation_settings, sup.supplier, sup.approval, sup.agreement TO qms_app_role;
GRANT SELECT, INSERT ON sup.evaluation TO qms_app_role;
