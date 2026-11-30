-- 0008_due_notifications.sql — due items, reminders/escalation and in-app notifications (KER-REQ-170..178).

CREATE TABLE kernel.due_item (
  tenant_id              uuid NOT NULL REFERENCES platform.tenant (id),
  id                     uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  kind                   text NOT NULL,
  record_type            text NOT NULL,
  record_id              text NOT NULL,
  title                  text NOT NULL,
  link                   text NOT NULL,
  due_at                 timestamptz NOT NULL,
  reminder_days          integer[] NOT NULL DEFAULT '{}',
  assignee_user_id       uuid,
  assignee_permission    text,
  escalate_at            timestamptz,
  escalate_to_permission text,
  status                 text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  created_at             timestamptz NOT NULL DEFAULT now(),
  closed_at              timestamptz,
  CHECK ((assignee_user_id IS NULL) <> (assignee_permission IS NULL)),
  CHECK ((escalate_at IS NULL) = (escalate_to_permission IS NULL))
);
CREATE UNIQUE INDEX due_item_one_open ON kernel.due_item (tenant_id, kind, record_type, record_id) WHERE status = 'open';

CREATE TABLE kernel.notification (
  tenant_id         uuid NOT NULL REFERENCES platform.tenant (id),
  id                uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id           uuid NOT NULL,
  kind              text NOT NULL,
  title             text NOT NULL,
  link              text NOT NULL,
  dedupe_key        text NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  delivery_status   text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  delivery_attempts integer NOT NULL DEFAULT 0,
  last_error        text,
  sent_at           timestamptz,
  read_at           timestamptz,
  UNIQUE (tenant_id, user_id, dedupe_key),
  FOREIGN KEY (tenant_id, user_id) REFERENCES kernel.app_user (tenant_id, id)
);

SELECT kernel.enable_tenant_rls('kernel.due_item');
SELECT kernel.enable_tenant_rls('kernel.notification');

GRANT SELECT, INSERT, UPDATE ON kernel.due_item, kernel.notification TO qms_app_role;
