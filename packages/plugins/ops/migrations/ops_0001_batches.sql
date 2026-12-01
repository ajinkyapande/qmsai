-- ops_0001_batches.sql — OPS part 1: routes, batches, step records, deviations, release, traceability (OPS-REQ-001..009).

CREATE SCHEMA ops;
REVOKE ALL ON SCHEMA ops FROM PUBLIC;
GRANT USAGE ON SCHEMA ops TO qms_app_role;

CREATE TABLE ops.settings (
  tenant_id uuid PRIMARY KEY REFERENCES platform.tenant (id),
  scheme    text NOT NULL
);

CREATE TABLE ops.product (
  tenant_id uuid NOT NULL REFERENCES platform.tenant (id),
  code      text NOT NULL,
  name      text NOT NULL,
  PRIMARY KEY (tenant_id, code)
);

CREATE TABLE ops.route (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  product_code text NOT NULL,
  version      integer NOT NULL,
  steps        jsonb NOT NULL,
  created_by   uuid NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, product_code, version),
  FOREIGN KEY (tenant_id, product_code) REFERENCES ops.product (tenant_id, code)
);
CREATE TRIGGER route_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ops.route FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE TABLE ops.batch (
  tenant_id            uuid NOT NULL REFERENCES platform.tenant (id),
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number               text NOT NULL,
  product_code         text NOT NULL,
  route_version        integer NOT NULL,
  planned_quantity     numeric NOT NULL CHECK (planned_quantity > 0),
  unit                 text NOT NULL,
  lot_id               uuid NOT NULL,
  status               text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'released', 'rejected', 'cancelled')),
  workflow_instance_id uuid NOT NULL,
  produced_quantity    numeric,
  rejected_quantity    numeric,
  completed_at         timestamptz,
  decided_by           uuid,
  decided_at           timestamptz,
  decision_reason      text,
  created_by           uuid NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, product_code, route_version) REFERENCES ops.route (tenant_id, product_code, version)
);

CREATE TABLE ops.step_record (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_id     uuid NOT NULL REFERENCES ops.batch (id),
  step_index   integer NOT NULL,
  step_key     text NOT NULL,
  values       jsonb NOT NULL,
  equipment    text[] NOT NULL DEFAULT '{}',
  notes        text,
  operator_id  uuid NOT NULL,
  signature_id uuid NOT NULL REFERENCES kernel.signature (id),
  recorded_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (batch_id, step_index)
);
CREATE TRIGGER step_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ops.step_record FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE TABLE ops.deviation (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_id    uuid NOT NULL REFERENCES ops.batch (id),
  step_key    text NOT NULL,
  parameter   text NOT NULL,
  value       numeric NOT NULL,
  range_text  text NOT NULL,
  decision    text,
  ncr_ref     text,
  resolved_by uuid,
  resolved_at timestamptz,
  CHECK ((resolved_at IS NULL) = (decision IS NULL))
);

CREATE TABLE ops.material (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_id    uuid NOT NULL REFERENCES ops.batch (id),
  material_lot text NOT NULL,
  item        text NOT NULL,
  quantity    numeric NOT NULL CHECK (quantity > 0),
  unit        text NOT NULL,
  recorded_by uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER material_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ops.material FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE TABLE ops.dispatch (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_id    uuid NOT NULL REFERENCES ops.batch (id),
  customer    text NOT NULL,
  quantity    numeric NOT NULL CHECK (quantity > 0),
  shipped_on  date NOT NULL,
  document_ref text,
  recorded_by uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER dispatch_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ops.dispatch FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

CREATE FUNCTION ops.batch_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('released', 'rejected', 'cancelled') THEN RAISE EXCEPTION 'a % batch cannot be changed', OLD.status USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER batch_final BEFORE UPDATE ON ops.batch FOR EACH ROW EXECUTE FUNCTION ops.batch_guard();
CREATE FUNCTION ops.deviation_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.resolved_at IS NOT NULL THEN RAISE EXCEPTION 'a resolved deviation cannot be changed' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER deviation_final BEFORE UPDATE ON ops.deviation FOR EACH ROW EXECUTE FUNCTION ops.deviation_guard();

SELECT kernel.enable_tenant_rls('ops.settings');
SELECT kernel.enable_tenant_rls('ops.product');
SELECT kernel.enable_tenant_rls('ops.route');
SELECT kernel.enable_tenant_rls('ops.batch');
SELECT kernel.enable_tenant_rls('ops.step_record');
SELECT kernel.enable_tenant_rls('ops.deviation');
SELECT kernel.enable_tenant_rls('ops.material');
SELECT kernel.enable_tenant_rls('ops.dispatch');

GRANT SELECT, INSERT, UPDATE ON ops.settings, ops.product, ops.batch, ops.deviation TO qms_app_role;
GRANT SELECT, INSERT ON ops.route, ops.step_record, ops.material, ops.dispatch TO qms_app_role;
