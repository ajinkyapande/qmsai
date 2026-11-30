-- 0002_identity.sql — users, roles, permissions per tenant (KER-REQ-100..102).

CREATE TABLE kernel.app_user (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email        text NOT NULL,
  display_name text NOT NULL,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX app_user_email_per_tenant ON kernel.app_user (tenant_id, lower(email));

CREATE TABLE kernel.role (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  key       text NOT NULL,
  name      text NOT NULL,
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE kernel.role_permission (
  tenant_id  uuid NOT NULL,
  role_key   text NOT NULL,
  permission text NOT NULL,
  PRIMARY KEY (tenant_id, role_key, permission),
  FOREIGN KEY (tenant_id, role_key) REFERENCES kernel.role (tenant_id, key) ON DELETE CASCADE
);

CREATE TABLE kernel.user_role (
  tenant_id   uuid NOT NULL,
  user_id     uuid NOT NULL,
  role_key    text NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id, role_key),
  FOREIGN KEY (tenant_id, user_id) REFERENCES kernel.app_user (tenant_id, id),
  FOREIGN KEY (tenant_id, role_key) REFERENCES kernel.role (tenant_id, key)
);

SELECT kernel.enable_tenant_rls('kernel.app_user');
SELECT kernel.enable_tenant_rls('kernel.role');
SELECT kernel.enable_tenant_rls('kernel.role_permission');
SELECT kernel.enable_tenant_rls('kernel.user_role');

GRANT SELECT, INSERT, UPDATE ON kernel.app_user TO qms_app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON kernel.role, kernel.role_permission, kernel.user_role TO qms_app_role;
