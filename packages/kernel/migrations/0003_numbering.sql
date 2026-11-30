-- 0003_numbering.sql — per-tenant numbering schemes and gap-free counters (KER-REQ-110..113).

CREATE TABLE kernel.numbering_scheme (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  key       text NOT NULL,
  pattern   text NOT NULL,
  padding   integer NOT NULL CHECK (padding BETWEEN 1 AND 10),
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE kernel.number_sequence (
  tenant_id  uuid NOT NULL,
  scheme_key text NOT NULL,
  scope      text NOT NULL,
  last_value bigint NOT NULL,
  PRIMARY KEY (tenant_id, scheme_key, scope),
  FOREIGN KEY (tenant_id, scheme_key) REFERENCES kernel.numbering_scheme (tenant_id, key)
);

SELECT kernel.enable_tenant_rls('kernel.numbering_scheme');
SELECT kernel.enable_tenant_rls('kernel.number_sequence');

GRANT SELECT, INSERT, UPDATE ON kernel.numbering_scheme, kernel.number_sequence TO qms_app_role;
