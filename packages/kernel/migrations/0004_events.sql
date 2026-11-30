-- 0004_events.sql — transactional outbox and per-subscriber delivery state (KER-REQ-120..124).

CREATE TABLE kernel.outbox (
  tenant_id      uuid NOT NULL REFERENCES platform.tenant (id),
  id             uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  position       bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  type           text NOT NULL CHECK (type ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$'),
  version        integer NOT NULL CHECK (version >= 1),
  payload        jsonb NOT NULL,
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  actor_user_id  uuid,
  correlation_id uuid NOT NULL,
  causation_id   uuid
);

CREATE TABLE kernel.event_delivery (
  tenant_id  uuid NOT NULL,
  event_id   uuid NOT NULL REFERENCES kernel.outbox (id),
  subscriber text NOT NULL,
  status     text NOT NULL CHECK (status IN ('delivered', 'failed', 'dead')),
  attempts   integer NOT NULL,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, subscriber)
);

SELECT kernel.enable_tenant_rls('kernel.outbox');
SELECT kernel.enable_tenant_rls('kernel.event_delivery');

-- Events are never changed or removed by the application.
GRANT SELECT, INSERT ON kernel.outbox TO qms_app_role;
GRANT SELECT, INSERT, UPDATE ON kernel.event_delivery TO qms_app_role;
