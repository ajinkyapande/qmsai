-- 0005_gates.sql — plugin enablement, gate settings and recorded evaluations (KER-REQ-130..134).

CREATE TABLE kernel.plugin_enablement (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  plugin     text NOT NULL,
  enabled    boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, plugin)
);

CREATE TABLE kernel.gate_setting (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  gate        text NOT NULL,
  provider    text NOT NULL,
  absent_mode text NOT NULL CHECK (absent_mode IN ('enforce', 'record_only', 'off')),
  PRIMARY KEY (tenant_id, gate, provider)
);

CREATE TABLE kernel.gate_evaluation (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  gate          text NOT NULL,
  context       jsonb NOT NULL,
  outcome       text NOT NULL CHECK (outcome IN ('pass', 'fail')),
  checks        jsonb NOT NULL,
  actor_user_id uuid,
  evaluated_at  timestamptz NOT NULL DEFAULT now()
);

SELECT kernel.enable_tenant_rls('kernel.plugin_enablement');
SELECT kernel.enable_tenant_rls('kernel.gate_setting');
SELECT kernel.enable_tenant_rls('kernel.gate_evaluation');

GRANT SELECT, INSERT, UPDATE ON kernel.plugin_enablement, kernel.gate_setting TO qms_app_role;
GRANT SELECT, INSERT ON kernel.gate_evaluation TO qms_app_role;
