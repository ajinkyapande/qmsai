-- mgt_0004_review.sql — management review (MGT-REQ-030..035).

ALTER TABLE mgt.settings ADD COLUMN review_scheme text;
ALTER TABLE mgt.settings ADD COLUMN review_interval_months integer CHECK (review_interval_months >= 1);

CREATE TABLE mgt.review (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  title                text NOT NULL,
  planned_date         date NOT NULL,
  period_from          date NOT NULL,
  period_to            date NOT NULL,
  chair_user_id        uuid NOT NULL,
  attendee_ids         uuid[] NOT NULL DEFAULT '{}',
  status               text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'held', 'closed', 'cancelled')),
  workflow_instance_id uuid NOT NULL,
  minutes              text,
  held_at              timestamptz,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  CHECK (period_to >= period_from)
);

CREATE TABLE mgt.review_input (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  review_id   uuid NOT NULL REFERENCES mgt.review (id),
  clause      text NOT NULL CHECK (clause IN ('a','b','c','d','e','f','g','h','i','j','k','l')),
  lines       jsonb NOT NULL DEFAULT '[]',
  notes       text,
  compiled_at timestamptz,
  PRIMARY KEY (review_id, clause)
);

CREATE TABLE mgt.review_output (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  id         uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  review_id  uuid NOT NULL REFERENCES mgt.review (id),
  clause     text NOT NULL CHECK (clause IN ('a','b','c','d')),
  decision   text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE mgt.review_action (
  tenant_id     uuid NOT NULL REFERENCES platform.tenant (id),
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  review_id     uuid NOT NULL REFERENCES mgt.review (id),
  output_id     uuid NOT NULL REFERENCES mgt.review_output (id),
  description   text NOT NULL,
  owner_user_id uuid NOT NULL,
  due_date      date NOT NULL,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  evidence      text,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (status = 'open' OR evidence IS NOT NULL)
);

-- After the minutes are approved the pack and outputs are frozen; actions of a closed or cancelled review are frozen.
CREATE FUNCTION mgt.review_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME = 'review' THEN
    v_status := OLD.status;
    IF v_status IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'a % review cannot be changed', v_status USING ERRCODE = '42501'; END IF;
    IF v_status = 'held' AND (NEW.minutes IS DISTINCT FROM OLD.minutes OR NEW.title IS DISTINCT FROM OLD.title OR NEW.period_from IS DISTINCT FROM OLD.period_from OR NEW.period_to IS DISTINCT FROM OLD.period_to) THEN
      RAISE EXCEPTION 'the minutes of a held review cannot be changed' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT status INTO v_status FROM mgt.review WHERE id = COALESCE(NEW.review_id, OLD.review_id);
    IF TG_TABLE_NAME IN ('review_input', 'review_output') AND v_status <> 'planned' THEN
      RAISE EXCEPTION 'the review pack of a % review cannot be changed', v_status USING ERRCODE = '42501';
    END IF;
    IF TG_TABLE_NAME = 'review_action' AND v_status IN ('closed', 'cancelled') THEN
      RAISE EXCEPTION 'the actions of a % review cannot be changed', v_status USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER review_guard BEFORE UPDATE ON mgt.review FOR EACH ROW EXECUTE FUNCTION mgt.review_guard();
CREATE TRIGGER review_input_guard BEFORE INSERT OR UPDATE OR DELETE ON mgt.review_input FOR EACH ROW EXECUTE FUNCTION mgt.review_guard();
CREATE TRIGGER review_output_guard BEFORE INSERT OR UPDATE OR DELETE ON mgt.review_output FOR EACH ROW EXECUTE FUNCTION mgt.review_guard();
CREATE TRIGGER review_action_guard BEFORE UPDATE ON mgt.review_action FOR EACH ROW EXECUTE FUNCTION mgt.review_guard();

SELECT kernel.enable_tenant_rls('mgt.review');
SELECT kernel.enable_tenant_rls('mgt.review_input');
SELECT kernel.enable_tenant_rls('mgt.review_output');
SELECT kernel.enable_tenant_rls('mgt.review_action');

GRANT SELECT, INSERT, UPDATE ON mgt.review, mgt.review_input, mgt.review_output, mgt.review_action TO qms_app_role;
GRANT DELETE ON mgt.review_output TO qms_app_role;
