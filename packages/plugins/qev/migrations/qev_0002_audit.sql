-- qev_0002_audit.sql — QEV part 2: internal audit (QEV-REQ-010..015).

ALTER TABLE qev.settings ADD COLUMN audit_scheme text;

CREATE TABLE qev.audit (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  title                text NOT NULL,
  kind                 text NOT NULL CHECK (kind IN ('planned', 'for_cause')),
  scope                text NOT NULL,
  clauses              text[] NOT NULL DEFAULT '{}',
  planned_date         date NOT NULL,
  auditor_user_id      uuid NOT NULL,
  auditee_department   text NOT NULL,
  auditee_ids          uuid[] NOT NULL,
  status               text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'reported', 'closed', 'cancelled')),
  workflow_instance_id uuid NOT NULL,
  started_at           timestamptz,
  report_summary       text,
  reported_at          timestamptz,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  CHECK (cardinality(auditee_ids) >= 1),
  CHECK (NOT (auditor_user_id = ANY (auditee_ids)))
);

CREATE TABLE qev.audit_item (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  id         uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  audit_id   uuid NOT NULL REFERENCES qev.audit (id),
  question   text NOT NULL,
  reference  text,
  result     text CHECK (result IN ('conforms', 'observation', 'minor_nc', 'major_nc')),
  evidence   text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE qev.audit_finding (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  audit_id    uuid NOT NULL REFERENCES qev.audit (id),
  grade       text NOT NULL CHECK (grade IN ('observation', 'minor_nc', 'major_nc')),
  description text NOT NULL,
  reference   text,
  capa_id     uuid REFERENCES qev.capa (id),
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- A closed or cancelled audit, and its checklist and findings, cannot be changed (QEV-REQ-014).
CREATE FUNCTION qev.audit_final_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME = 'audit' THEN v_status := OLD.status;
  ELSE SELECT status INTO v_status FROM qev.audit WHERE id = OLD.audit_id;
  END IF;
  IF v_status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'a % audit cannot be changed', v_status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER audit_final BEFORE UPDATE ON qev.audit FOR EACH ROW EXECUTE FUNCTION qev.audit_final_guard();
CREATE TRIGGER audit_item_final BEFORE UPDATE ON qev.audit_item FOR EACH ROW EXECUTE FUNCTION qev.audit_final_guard();
CREATE TRIGGER audit_finding_final BEFORE UPDATE ON qev.audit_finding FOR EACH ROW EXECUTE FUNCTION qev.audit_final_guard();

SELECT kernel.enable_tenant_rls('qev.audit');
SELECT kernel.enable_tenant_rls('qev.audit_item');
SELECT kernel.enable_tenant_rls('qev.audit_finding');

GRANT SELECT, INSERT, UPDATE ON qev.audit, qev.audit_item, qev.audit_finding TO qms_app_role;
