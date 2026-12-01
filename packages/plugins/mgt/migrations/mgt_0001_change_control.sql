-- mgt_0001_change_control.sql — MGT plugin part 1: change control (MGT-REQ-001..008).

CREATE SCHEMA mgt;
REVOKE ALL ON SCHEMA mgt FROM PUBLIC;
GRANT USAGE ON SCHEMA mgt TO qms_app_role;

CREATE TABLE mgt.settings (
  tenant_id        uuid PRIMARY KEY REFERENCES platform.tenant (id),
  numbering_scheme text NOT NULL
);

CREATE TABLE mgt.function (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  key       text NOT NULL,
  name      text NOT NULL,
  role_key  text NOT NULL,
  PRIMARY KEY (tenant_id, key),
  FOREIGN KEY (tenant_id, role_key) REFERENCES kernel.role (tenant_id, key)
);

CREATE TABLE mgt.change_type (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  code            text NOT NULL,
  name            text NOT NULL,
  functions       text[] NOT NULL,
  action_template jsonb NOT NULL,   -- [{ kind: document | training | validation | other, title }]
  PRIMARY KEY (tenant_id, code)
);

CREATE TABLE mgt.change (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  type_code            text NOT NULL,
  title                text NOT NULL,
  description          text NOT NULL,
  reason               text NOT NULL,
  impacted             text[] NOT NULL DEFAULT '{}',
  risk_assessment      text NOT NULL,
  target_date          date NOT NULL,
  resources            text NOT NULL DEFAULT '',
  functions            text[] NOT NULL,   -- required assessing functions, fixed when raised
  initiator_user_id    uuid NOT NULL,
  status               text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'assessment', 'implementation', 'closed', 'rejected', 'cancelled')),
  workflow_instance_id uuid,
  approved_at          timestamptz,
  closure_evidence     text,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, type_code) REFERENCES mgt.change_type (tenant_id, code)
);

CREATE TABLE mgt.assessment (
  tenant_id              uuid NOT NULL REFERENCES platform.tenant (id),
  id                     uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  change_id              uuid NOT NULL REFERENCES mgt.change (id),
  function_key           text NOT NULL,
  assessor_user_id       uuid NOT NULL,
  qms_impact             text NOT NULL,
  device_impact          text NOT NULL,
  authority_notification boolean NOT NULL,
  comments               text,
  signature_id           uuid NOT NULL REFERENCES kernel.signature (id),
  assessed_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (change_id, function_key)
);
CREATE TRIGGER assessment_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.assessment
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE TABLE mgt.action (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  change_id     uuid NOT NULL REFERENCES mgt.change (id),
  kind          text NOT NULL CHECK (kind IN ('document', 'training', 'validation', 'other')),
  title         text NOT NULL,
  owner_user_id uuid NOT NULL,
  due_date      date NOT NULL,
  doc_number    text,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  evidence      text,
  completed_by  uuid,
  completed_at  timestamptz,
  CHECK (status = 'open' OR evidence IS NOT NULL)
);

-- MGT-REQ-007: a finished change (and its actions) cannot be changed, also not by direct SQL.
CREATE FUNCTION mgt.change_final() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME = 'change' THEN v_status := OLD.status;
  ELSE SELECT status INTO v_status FROM mgt.change WHERE id = OLD.change_id;
  END IF;
  IF v_status IN ('closed', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'a % change cannot be changed', v_status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER change_final BEFORE UPDATE ON mgt.change FOR EACH ROW EXECUTE FUNCTION mgt.change_final();
CREATE TRIGGER action_final BEFORE UPDATE ON mgt.action FOR EACH ROW EXECUTE FUNCTION mgt.change_final();

SELECT kernel.enable_tenant_rls('mgt.settings');
SELECT kernel.enable_tenant_rls('mgt.function');
SELECT kernel.enable_tenant_rls('mgt.change_type');
SELECT kernel.enable_tenant_rls('mgt.change');
SELECT kernel.enable_tenant_rls('mgt.assessment');
SELECT kernel.enable_tenant_rls('mgt.action');

GRANT SELECT, INSERT, UPDATE ON mgt.settings, mgt.function, mgt.change_type, mgt.change, mgt.action TO qms_app_role;
GRANT SELECT, INSERT ON mgt.assessment TO qms_app_role;
