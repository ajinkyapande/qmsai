-- 0001_foundation.sql
-- Kernel foundation: roles, tenant registry, tenant RLS helper, hash-chained append-only audit trail.
-- Requirements: KER-REQ-010..014, KER-REQ-020..025 (docs/requirements/KERNEL.md).

CREATE SCHEMA IF NOT EXISTS platform;
CREATE SCHEMA kernel;

-- ---------------------------------------------------------------------------
-- Roles (cluster-wide, created once). Login users are created per environment
-- and granted qms_app_role; they never own tables and cannot bypass RLS.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qms_app_role') THEN
    CREATE ROLE qms_app_role NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qms_audit_writer') THEN
    CREATE ROLE qms_audit_writer NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

-- Managed Postgres (e.g. Supabase): the migrating user is not a superuser and must be able to SET ROLE to
-- qms_audit_writer to make it the owner of kernel.audit_append below. No-op for superusers.
DO $$
BEGIN
  IF NOT pg_has_role(current_user, 'qms_audit_writer', 'SET') THEN
    EXECUTE format('GRANT qms_audit_writer TO %I', current_user);
  END IF;
END $$;

REVOKE ALL ON SCHEMA kernel FROM PUBLIC;
REVOKE ALL ON SCHEMA platform FROM PUBLIC;
GRANT USAGE ON SCHEMA kernel TO qms_app_role, qms_audit_writer;

-- ---------------------------------------------------------------------------
-- Tenant registry (platform table: no tenant_id, no access for the runtime role).
-- ---------------------------------------------------------------------------
CREATE TABLE platform.tenant (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL UNIQUE,
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'offboarded')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Tenant context. Fails closed when no tenant is set for the transaction.
-- ---------------------------------------------------------------------------
CREATE FUNCTION kernel.current_tenant_id() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v text := current_setting('app.tenant_id', true);
BEGIN
  IF v IS NULL OR v = '' THEN
    RAISE EXCEPTION 'no tenant context: app.tenant_id is not set for this transaction'
      USING ERRCODE = '42501';
  END IF;
  RETURN v::uuid;
END $$;
REVOKE ALL ON FUNCTION kernel.current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kernel.current_tenant_id() TO qms_app_role, qms_audit_writer;

-- One helper for every tenant table (kernel and plugins): enable + force RLS and add the policy.
CREATE FUNCTION kernel.enable_tenant_rls(tbl regclass) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON %s '
    'USING (tenant_id = (SELECT kernel.current_tenant_id())) '
    'WITH CHECK (tenant_id = (SELECT kernel.current_tenant_id()))', tbl);
END $$;
REVOKE ALL ON FUNCTION kernel.enable_tenant_rls(regclass) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Audit trail: append-only, gap-free per tenant, SHA-256 hash chain.
-- ---------------------------------------------------------------------------
CREATE TABLE kernel.audit_chain_head (
  tenant_id uuid PRIMARY KEY REFERENCES platform.tenant (id),
  last_seq  bigint NOT NULL,
  last_hash bytea NOT NULL
);

CREATE TABLE kernel.audit_event (
  tenant_id      uuid NOT NULL REFERENCES platform.tenant (id),
  seq            bigint NOT NULL,
  occurred_at    timestamptz NOT NULL,
  actor_user_id  uuid,
  action         text NOT NULL,
  record_type    text NOT NULL,
  record_id      text NOT NULL,
  record_version integer,
  before         jsonb,
  after          jsonb,
  reason         text,
  prev_hash      bytea NOT NULL,
  hash           bytea NOT NULL,
  PRIMARY KEY (tenant_id, seq)
);

SELECT kernel.enable_tenant_rls('kernel.audit_chain_head');
SELECT kernel.enable_tenant_rls('kernel.audit_event');

-- No role may change or remove audit events (fires for the owner too).
CREATE FUNCTION kernel.reject_audit_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'kernel.audit_event is append-only (% rejected)', TG_OP USING ERRCODE = '42501';
END $$;

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON kernel.audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_audit_change();

-- Canonical text of an event; the hash covers exactly this text (jsonb output order is deterministic).
CREATE FUNCTION kernel.audit_canonical(
  p_tenant uuid, p_seq bigint, p_at timestamptz, p_actor uuid, p_action text, p_record_type text,
  p_record_id text, p_record_version integer, p_before jsonb, p_after jsonb, p_reason text
) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'tenant_id', p_tenant,
    'seq', p_seq,
    'occurred_at', to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'actor_user_id', p_actor,
    'action', p_action,
    'record_type', p_record_type,
    'record_id', p_record_id,
    'record_version', p_record_version,
    'before', p_before,
    'after', p_after,
    'reason', p_reason
  )::text
$$;
REVOKE ALL ON FUNCTION kernel.audit_canonical(uuid, bigint, timestamptz, uuid, text, text, text, integer, jsonb, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kernel.audit_canonical(uuid, bigint, timestamptz, uuid, text, text, text, integer, jsonb, jsonb, text)
  TO qms_app_role, qms_audit_writer;

-- The only way to write audit events. Runs as qms_audit_writer (no BYPASSRLS), tenant and actor come
-- from the transaction context, never from the caller.
CREATE FUNCTION kernel.audit_append(
  p_action text, p_record_type text, p_record_id text, p_record_version integer,
  p_before jsonb, p_after jsonb, p_reason text
) RETURNS TABLE (seq bigint, hash bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_tenant uuid := kernel.current_tenant_id();
  v_actor  uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  v_at     timestamptz := now();
  v_seq    bigint;
  v_prev   bytea;
  v_hash   bytea;
BEGIN
  INSERT INTO kernel.audit_chain_head (tenant_id, last_seq, last_hash)
  VALUES (v_tenant, 0, decode(repeat('00', 32), 'hex'))
  ON CONFLICT (tenant_id) DO NOTHING;

  -- Row lock serialises appends per tenant: gap-free sequence, linear chain.
  SELECT h.last_seq, h.last_hash INTO v_seq, v_prev
  FROM kernel.audit_chain_head h WHERE h.tenant_id = v_tenant FOR UPDATE;

  v_seq := v_seq + 1;
  v_hash := sha256(v_prev || convert_to(kernel.audit_canonical(
    v_tenant, v_seq, v_at, v_actor, p_action, p_record_type, p_record_id, p_record_version,
    p_before, p_after, p_reason), 'UTF8'));

  INSERT INTO kernel.audit_event (tenant_id, seq, occurred_at, actor_user_id, action, record_type, record_id,
                                  record_version, before, after, reason, prev_hash, hash)
  VALUES (v_tenant, v_seq, v_at, v_actor, p_action, p_record_type, p_record_id,
          p_record_version, p_before, p_after, p_reason, v_prev, v_hash);

  UPDATE kernel.audit_chain_head SET last_seq = v_seq, last_hash = v_hash WHERE tenant_id = v_tenant;

  RETURN QUERY SELECT v_seq, v_hash;
END $$;

GRANT SELECT, INSERT, UPDATE ON kernel.audit_chain_head TO qms_audit_writer;
GRANT INSERT ON kernel.audit_event TO qms_audit_writer;
-- Non-superusers may only transfer ownership to a role with CREATE on the schema: grant it for the transfer only.
GRANT CREATE ON SCHEMA kernel TO qms_audit_writer;
ALTER FUNCTION kernel.audit_append(text, text, text, integer, jsonb, jsonb, text) OWNER TO qms_audit_writer;
REVOKE CREATE ON SCHEMA kernel FROM qms_audit_writer;
REVOKE ALL ON FUNCTION kernel.audit_append(text, text, text, integer, jsonb, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kernel.audit_append(text, text, text, integer, jsonb, jsonb, text) TO qms_app_role;

-- Runtime role: read its own tenant's events and chain head (RLS), nothing else.
GRANT SELECT ON kernel.audit_event, kernel.audit_chain_head TO qms_app_role;
