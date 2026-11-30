-- peo_0001_training.sql — PEO plugin: training settings, matrix, assignments, question banks, attempts, verifications.
-- Requirements: PEO-REQ-001..050 (docs/requirements/PEO.md).

CREATE SCHEMA peo;
REVOKE ALL ON SCHEMA peo FROM PUBLIC;
GRANT USAGE ON SCHEMA peo TO qms_app_role;

-- Q-001 / Q-040: no defaults on purpose; a tenant row exists only once the tenant has decided.
CREATE TABLE peo.settings (
  tenant_id                     uuid PRIMARY KEY REFERENCES platform.tenant (id),
  assign_on                     text NOT NULL CHECK (assign_on IN ('approved', 'effective')),
  effectivity_requires_training boolean NOT NULL,
  pass_mark_percent             integer NOT NULL CHECK (pass_mark_percent BETWEEN 1 AND 100),
  max_attempts                  integer CHECK (max_attempts >= 1),
  due_days                      integer NOT NULL CHECK (due_days >= 1),
  reminder_days                 integer[] NOT NULL
);

CREATE TABLE peo.matrix_rule (
  tenant_id          uuid NOT NULL REFERENCES platform.tenant (id),
  document_type_code text NOT NULL,
  department         text NOT NULL,           -- '*' = every department
  role_key           text NOT NULL,
  PRIMARY KEY (tenant_id, document_type_code, department, role_key)
);

-- PEO's own copy of the revision facts it learns from DOC events (PEO never reads DOC tables).
CREATE TABLE peo.revision (
  tenant_id          uuid NOT NULL REFERENCES platform.tenant (id),
  revision_id        uuid NOT NULL PRIMARY KEY,
  document_id        uuid NOT NULL,
  doc_number         text NOT NULL,
  revision_no        integer NOT NULL,
  document_type_code text NOT NULL,
  department         text,
  training_required  boolean NOT NULL,
  effective_date     date,
  status             text NOT NULL CHECK (status IN ('approved', 'effective', 'closed'))
);

CREATE TABLE peo.assignment (
  tenant_id    uuid NOT NULL REFERENCES platform.tenant (id),
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  revision_id  uuid NOT NULL REFERENCES peo.revision (revision_id),
  user_id      uuid NOT NULL,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  due_date     date NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (revision_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES kernel.app_user (tenant_id, id)
);

CREATE TABLE peo.question (
  tenant_id   uuid NOT NULL REFERENCES platform.tenant (id),
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  revision_id uuid NOT NULL REFERENCES peo.revision (revision_id),
  position    integer NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('true_false', 'fill_in')),
  text        text NOT NULL,
  key_true    boolean,
  accepted    text[],
  marks       integer NOT NULL CHECK (marks >= 1),
  UNIQUE (revision_id, position),
  CHECK ((kind = 'true_false' AND key_true IS NOT NULL AND accepted IS NULL)
      OR (kind = 'fill_in' AND key_true IS NULL AND cardinality(accepted) >= 1))
);
CREATE UNIQUE INDEX question_text_once ON peo.question (revision_id, lower(btrim(text)));

CREATE TABLE peo.attempt (
  tenant_id         uuid NOT NULL REFERENCES platform.tenant (id),
  id                uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  assignment_id     uuid NOT NULL REFERENCES peo.assignment (id),
  attempt_no        integer NOT NULL CHECK (attempt_no >= 1),
  kind              text NOT NULL CHECK (kind IN ('assessment', 'acknowledgement')),
  answers           jsonb,
  score             integer,
  max_score         integer,
  percent           numeric(5, 2),
  pass_mark_percent integer,
  passed            boolean NOT NULL,
  signature_id      uuid NOT NULL REFERENCES kernel.signature (id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, attempt_no),
  CHECK (kind = 'acknowledgement' OR (answers IS NOT NULL AND score IS NOT NULL AND max_score IS NOT NULL AND pass_mark_percent IS NOT NULL))
);

CREATE TABLE peo.verification (
  tenant_id        uuid NOT NULL REFERENCES platform.tenant (id),
  id               uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  assignment_id    uuid NOT NULL UNIQUE REFERENCES peo.assignment (id),
  attempt_id       uuid NOT NULL REFERENCES peo.attempt (id),
  verifier_user_id uuid NOT NULL,
  signature_id     uuid NOT NULL REFERENCES kernel.signature (id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Training records are permanent (PEO-REQ-021, 023).
CREATE TRIGGER attempt_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON peo.attempt
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();
CREATE TRIGGER verification_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON peo.verification
  FOR EACH STATEMENT EXECUTE FUNCTION kernel.reject_change();

SELECT kernel.enable_tenant_rls('peo.settings');
SELECT kernel.enable_tenant_rls('peo.matrix_rule');
SELECT kernel.enable_tenant_rls('peo.revision');
SELECT kernel.enable_tenant_rls('peo.assignment');
SELECT kernel.enable_tenant_rls('peo.question');
SELECT kernel.enable_tenant_rls('peo.attempt');
SELECT kernel.enable_tenant_rls('peo.verification');

GRANT SELECT, INSERT, UPDATE ON peo.settings, peo.revision, peo.assignment TO qms_app_role;
GRANT SELECT, INSERT, DELETE ON peo.matrix_rule, peo.question TO qms_app_role;
GRANT SELECT, INSERT ON peo.attempt, peo.verification TO qms_app_role;
