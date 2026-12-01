-- doc_0004_access.sql — DOC permissions per document type and department (DOC-REQ-092).

-- A role with scope rows applies only to matching documents; a role without any applies to all ('*' = any).
CREATE TABLE doc.role_scope (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  role_key   text NOT NULL,
  type_code  text NOT NULL,
  department text NOT NULL,
  PRIMARY KEY (tenant_id, role_key, type_code, department),
  FOREIGN KEY (tenant_id, role_key) REFERENCES kernel.role (tenant_id, key) ON DELETE CASCADE
);

SELECT kernel.enable_tenant_rls('doc.role_scope');
GRANT SELECT, INSERT, DELETE ON doc.role_scope TO qms_app_role;

-- May this active user use `permission` on a document of this type and department? (RLS keeps it in the tenant.)
CREATE FUNCTION doc.user_may(p_user uuid, p_permission text, p_type text, p_department text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
      FROM kernel.user_role ur
      JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = p_permission
      JOIN kernel.app_user u ON u.id = ur.user_id AND u.status = 'active'
     WHERE ur.user_id = p_user
       AND (NOT EXISTS (SELECT 1 FROM doc.role_scope s WHERE s.role_key = ur.role_key)
            OR EXISTS (SELECT 1 FROM doc.role_scope s
                        WHERE s.role_key = ur.role_key
                          AND (s.type_code = '*' OR s.type_code = p_type)
                          AND (s.department = '*' OR s.department = p_department))))
$$;
GRANT EXECUTE ON FUNCTION doc.user_may(uuid, text, text, text) TO qms_app_role;
