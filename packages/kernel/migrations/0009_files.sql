-- 0009_files.sql — file metadata for the object store; never deleted by the application (KER-REQ-180..183).

CREATE TABLE kernel.file_object (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL PRIMARY KEY,
  path         text NOT NULL UNIQUE,
  plugin       text NOT NULL,
  record_type  text NOT NULL,
  record_id    text NOT NULL,
  file_name    text NOT NULL,
  content_type text NOT NULL,
  size         bigint NOT NULL CHECK (size > 0),
  sha256       text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'stored')),
  uploaded_by  uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  stored_at    timestamptz,
  CHECK (path LIKE 't/' || tenant_id || '/%')
);

SELECT kernel.enable_tenant_rls('kernel.file_object');

GRANT SELECT, INSERT, UPDATE ON kernel.file_object TO qms_app_role;
