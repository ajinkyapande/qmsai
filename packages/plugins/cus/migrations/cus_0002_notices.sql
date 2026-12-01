-- cus_0002_notices.sql — CUS part 2: advisory notices and recall (CUS-REQ-010..014).

ALTER TABLE cus.settings ADD COLUMN notice_scheme text;

CREATE TABLE cus.notice (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  kind                 text NOT NULL CHECK (kind IN ('advisory_notice', 'recall', 'field_safety_notice', 'mock_recall')),
  reason               text NOT NULL,
  products             text NOT NULL,
  lots                 text[] NOT NULL DEFAULT '{}',
  customer_action      text NOT NULL,
  complaint_ref        text,
  raised_by            uuid NOT NULL,
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'issued', 'closed', 'cancelled')),
  workflow_instance_id uuid NOT NULL,
  issued_on            date,
  effectiveness        text,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number)
);

CREATE TABLE cus.notice_recipient (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  notice_id       uuid NOT NULL REFERENCES cus.notice (id),
  customer        text NOT NULL,
  contact         text NOT NULL,
  quantity        text,
  acknowledged_on date,
  response        text,
  justification   text,
  created_at      timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE cus.notice_authority (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  notice_id   uuid NOT NULL REFERENCES cus.notice (id),
  authority   text NOT NULL,
  notified_on date NOT NULL,
  reference   text NOT NULL,
  recorded_by uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER notice_authority_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON cus.notice_authority FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE FUNCTION cus.notice_final_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME = 'notice' THEN v_status := OLD.status;
  ELSE SELECT status INTO v_status FROM cus.notice WHERE id = OLD.notice_id;
  END IF;
  IF v_status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'a % notice cannot be changed', v_status USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER notice_final BEFORE UPDATE ON cus.notice FOR EACH ROW EXECUTE FUNCTION cus.notice_final_guard();
CREATE TRIGGER notice_recipient_final BEFORE UPDATE OR DELETE ON cus.notice_recipient FOR EACH ROW EXECUTE FUNCTION cus.notice_final_guard();

SELECT kernel.enable_tenant_rls('cus.notice');
SELECT kernel.enable_tenant_rls('cus.notice_recipient');
SELECT kernel.enable_tenant_rls('cus.notice_authority');

GRANT SELECT, INSERT, UPDATE ON cus.notice TO qms_app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON cus.notice_recipient TO qms_app_role;
GRANT SELECT, INSERT ON cus.notice_authority TO qms_app_role;
