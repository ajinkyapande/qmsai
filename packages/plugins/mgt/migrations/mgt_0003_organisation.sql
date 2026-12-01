-- mgt_0003_organisation.sql — positions, RACI, organisation approvals, MR appointments, communication log (MGT-REQ-020..024).

CREATE TABLE mgt.position (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  key         text NOT NULL,
  title       text NOT NULL,
  department  text,
  reports_to  text,
  role_keys   text[] NOT NULL DEFAULT '{}',
  holder_ids  uuid[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (tenant_id, key),
  FOREIGN KEY (tenant_id, reports_to) REFERENCES mgt.position (tenant_id, key)
);

CREATE TABLE mgt.process (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  key       text NOT NULL,
  name      text NOT NULL,
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE mgt.raci (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  process_key  text NOT NULL,
  position_key text NOT NULL,
  letter       text NOT NULL CHECK (letter IN ('R', 'A', 'C', 'I')),
  PRIMARY KEY (tenant_id, process_key, position_key),
  FOREIGN KEY (tenant_id, process_key) REFERENCES mgt.process (tenant_id, key),
  FOREIGN KEY (tenant_id, position_key) REFERENCES mgt.position (tenant_id, key)
);

CREATE TABLE mgt.org_version (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  version      integer NOT NULL CHECK (version >= 1),
  reason       text NOT NULL,
  snapshot     jsonb NOT NULL,
  approved_by  uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  approved_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, version)
);

CREATE TABLE mgt.mr_appointment (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id      uuid NOT NULL,
  start_date   date NOT NULL,
  appointed_by uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  appointed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE mgt.communication (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  occurred_on   date NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('meeting', 'notice', 'other')),
  subject       text NOT NULL,
  participants  uuid[] NOT NULL DEFAULT '{}',
  summary       text NOT NULL,
  decisions     text,
  corrects_id   uuid REFERENCES mgt.communication (id),
  correction_reason text,
  recorded_by   uuid NOT NULL,
  recorded_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((corrects_id IS NULL) = (correction_reason IS NULL))
);

CREATE TRIGGER org_version_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.org_version FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER mr_appointment_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.mr_appointment FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER communication_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.communication FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

SELECT kernel.enable_tenant_rls('mgt.position');
SELECT kernel.enable_tenant_rls('mgt.process');
SELECT kernel.enable_tenant_rls('mgt.raci');
SELECT kernel.enable_tenant_rls('mgt.org_version');
SELECT kernel.enable_tenant_rls('mgt.mr_appointment');
SELECT kernel.enable_tenant_rls('mgt.communication');

GRANT SELECT, INSERT, UPDATE ON mgt.position, mgt.process TO qms_app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON mgt.raci TO qms_app_role;
GRANT SELECT, INSERT ON mgt.org_version, mgt.mr_appointment, mgt.communication TO qms_app_role;
