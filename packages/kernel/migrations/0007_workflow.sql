-- 0007_workflow.sql — workflow definitions as data, instances pinned to a version, permanent history (KER-REQ-150..161).

CREATE TABLE kernel.workflow_definition (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  key          text NOT NULL,
  version      integer NOT NULL CHECK (version >= 1),
  definition   jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid,
  PRIMARY KEY (tenant_id, key, version)
);

CREATE TABLE kernel.workflow_instance (
  tenant_id        uuid NOT NULL,
  id               uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workflow_key     text NOT NULL,
  workflow_version integer NOT NULL,
  record_type      text NOT NULL,
  record_id        text NOT NULL,
  state            text NOT NULL,
  version          integer NOT NULL DEFAULT 1,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, record_type, record_id),
  FOREIGN KEY (tenant_id, workflow_key, workflow_version) REFERENCES kernel.workflow_definition (tenant_id, key, version)
);

CREATE TABLE kernel.workflow_step (
  tenant_id           uuid NOT NULL,
  instance_id         uuid NOT NULL REFERENCES kernel.workflow_instance (id),
  seq                 integer NOT NULL,
  action              text NOT NULL,
  from_state          text NOT NULL,
  to_state            text NOT NULL,
  actor_user_id       uuid NOT NULL,
  signature_id        uuid REFERENCES kernel.signature (id),
  gate_evaluation_ids uuid[] NOT NULL DEFAULT '{}',
  reason              text,
  occurred_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id, seq)
);

SELECT kernel.enable_tenant_rls('kernel.workflow_definition');
SELECT kernel.enable_tenant_rls('kernel.workflow_instance');
SELECT kernel.enable_tenant_rls('kernel.workflow_step');

-- Published definitions and history steps are permanent (fires for the owner too).
CREATE TRIGGER workflow_definition_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON kernel.workflow_definition
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER workflow_step_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON kernel.workflow_step
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

GRANT SELECT, INSERT ON kernel.workflow_definition, kernel.workflow_step TO qms_app_role;
GRANT SELECT, INSERT, UPDATE ON kernel.workflow_instance TO qms_app_role;
