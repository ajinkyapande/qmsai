-- doc_0002_periodic_review.sql — periodic review settings and permanent review records (DOC-REQ-041..043).

ALTER TABLE doc.settings
  -- Q-036: how a "no change" review is handled. NULL until the tenant decides (reviews are refused until then).
  ADD COLUMN periodic_no_change_mode text CHECK (periodic_no_change_mode IN ('new_revision', 'renew_due_date')),
  ADD COLUMN review_reminder_days integer[] NOT NULL DEFAULT '{}',
  ADD COLUMN review_escalate_after_days integer CHECK (review_escalate_after_days >= 1),
  ADD COLUMN review_escalate_permission text,
  ADD CONSTRAINT settings_review_escalation_pair CHECK ((review_escalate_after_days IS NULL) = (review_escalate_permission IS NULL));

CREATE TABLE doc.periodic_review (
  tenant_id             uuid NOT NULL REFERENCES platform.tenant (id),
  id                    uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  revision_id           uuid NOT NULL REFERENCES doc.revision (id),
  outcome               text NOT NULL CHECK (outcome IN ('no_change', 'revision_needed')),
  comment               text,
  reviewer_user_id      uuid NOT NULL,
  signature_id          uuid NOT NULL REFERENCES kernel.signature (id),
  resulting_revision_id uuid REFERENCES doc.revision (id),
  next_due_date         date,
  completed_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (outcome = 'no_change' OR comment IS NOT NULL)
);

SELECT kernel.enable_tenant_rls('doc.periodic_review');

CREATE TRIGGER periodic_review_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON doc.periodic_review
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

GRANT SELECT, INSERT ON doc.periodic_review TO qms_app_role;
