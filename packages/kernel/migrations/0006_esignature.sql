-- 0006_esignature.sql — electronic signatures, permanent once written (KER-REQ-140..145).

CREATE TABLE kernel.signature (
  tenant_id      uuid NOT NULL,
  id             uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id        uuid NOT NULL,
  signed_at      timestamptz NOT NULL DEFAULT now(),
  meaning        text NOT NULL CHECK (btrim(meaning) <> ''),
  reason         text,
  record_type    text NOT NULL,
  record_id      text NOT NULL,
  record_version integer NOT NULL,
  content_hash   text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  auth_method    text NOT NULL,
  FOREIGN KEY (tenant_id, user_id) REFERENCES kernel.app_user (tenant_id, id)
);

SELECT kernel.enable_tenant_rls('kernel.signature');

-- Generic guard for permanent tables (fires for the owner too).
CREATE FUNCTION kernel.reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '%.% is append-only (% rejected)', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP USING ERRCODE = '42501';
END $$;

CREATE TRIGGER signature_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON kernel.signature
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

GRANT SELECT, INSERT ON kernel.signature TO qms_app_role;
