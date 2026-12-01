-- 0011_lots.sql — kernel lot status service (KER-REQ-210..213).

CREATE TABLE kernel.lot (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  id         uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lot_number text NOT NULL,
  item       text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('material', 'product')),
  quantity   numeric,
  unit       text,
  origin     text NOT NULL,
  status     text NOT NULL DEFAULT 'quarantine' CHECK (status IN ('quarantine', 'released', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, lot_number)
);

CREATE TABLE kernel.lot_hold (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lot_id      uuid NOT NULL REFERENCES kernel.lot (id),
  source      text NOT NULL,
  reference   text NOT NULL,
  reason      text NOT NULL,
  placed_by   uuid,
  placed_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  lifted_by   uuid,
  lifted_at   timestamptz,
  lift_reason text,
  CHECK ((lifted_at IS NULL) = (lift_reason IS NULL))
);

CREATE TABLE kernel.lot_status_change (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lot_id       uuid NOT NULL REFERENCES kernel.lot (id),
  from_status  text NOT NULL,
  to_status    text NOT NULL,
  reason       text NOT NULL,
  changed_by   uuid,
  signature_id uuid REFERENCES kernel.signature (id),
  changed_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER lot_status_change_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON kernel.lot_status_change FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

-- A lifted hold cannot be changed again.
CREATE FUNCTION kernel.lot_hold_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.lifted_at IS NOT NULL THEN RAISE EXCEPTION 'a lifted hold cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lot_hold_final BEFORE UPDATE OR DELETE ON kernel.lot_hold FOR EACH ROW EXECUTE FUNCTION kernel.lot_hold_guard();

SELECT kernel.enable_tenant_rls('kernel.lot');
SELECT kernel.enable_tenant_rls('kernel.lot_hold');
SELECT kernel.enable_tenant_rls('kernel.lot_status_change');

GRANT SELECT, INSERT, UPDATE ON kernel.lot, kernel.lot_hold TO qms_app_role;
GRANT SELECT, INSERT ON kernel.lot_status_change TO qms_app_role;
