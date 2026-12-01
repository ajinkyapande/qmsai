-- mgt_0002_policy_objectives.sql — quality policy and objectives (MGT-REQ-010..015).

CREATE TABLE mgt.policy (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  version         integer NOT NULL CHECK (version >= 1),
  statement       text NOT NULL,
  review_due_date date,
  published_by    uuid NOT NULL,
  signature_id    uuid NOT NULL REFERENCES kernel.signature (id),
  published_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, version)
);

CREATE TABLE mgt.policy_ack (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  version         integer NOT NULL,
  user_id         uuid NOT NULL,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, version, user_id),
  FOREIGN KEY (tenant_id, version) REFERENCES mgt.policy (tenant_id, version)
);

CREATE TABLE mgt.objective_settings (
  tenant_id               uuid PRIMARY KEY REFERENCES platform.tenant (id),
  amber_band_percent      numeric CHECK (amber_band_percent > 0),
  escalate_after_red      integer CHECK (escalate_after_red >= 1),
  escalate_to_permission  text,
  CHECK ((escalate_after_red IS NULL) = (escalate_to_permission IS NULL))
);

CREATE TABLE mgt.objective (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ref           text NOT NULL,
  statement     text NOT NULL,
  metric        text NOT NULL,
  unit          text NOT NULL DEFAULT '',
  direction     text NOT NULL CHECK (direction IN ('higher', 'lower')),
  target        numeric NOT NULL,
  owner_user_id uuid NOT NULL,
  department    text,
  period        text NOT NULL CHECK (period IN ('monthly', 'quarterly', 'half_yearly', 'yearly')),
  start_date    date NOT NULL,
  end_date      date NOT NULL,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  UNIQUE (tenant_id, ref)
);

CREATE TABLE mgt.measurement (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  objective_id uuid NOT NULL REFERENCES mgt.objective (id),
  period_start date NOT NULL,
  actual       numeric NOT NULL,
  comment      text,
  reason       text,
  recorded_by  uuid NOT NULL,
  recorded_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX measurement_objective ON mgt.measurement (objective_id, period_start, recorded_at);

CREATE TRIGGER policy_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.policy FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER policy_ack_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.policy_ack FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER measurement_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON mgt.measurement FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

SELECT kernel.enable_tenant_rls('mgt.policy');
SELECT kernel.enable_tenant_rls('mgt.policy_ack');
SELECT kernel.enable_tenant_rls('mgt.objective_settings');
SELECT kernel.enable_tenant_rls('mgt.objective');
SELECT kernel.enable_tenant_rls('mgt.measurement');

GRANT SELECT, INSERT ON mgt.policy, mgt.policy_ack, mgt.measurement TO qms_app_role;
GRANT SELECT, INSERT, UPDATE ON mgt.objective_settings, mgt.objective TO qms_app_role;
