-- doc_0001_documents.sql — DOC plugin: document types, templates, documents, revisions, sections, links.
-- Requirements: DOC-REQ-001..030, 040, 094 (docs/requirements/DOC.md).

CREATE SCHEMA doc;
REVOKE ALL ON SCHEMA doc FROM PUBLIC;
GRANT USAGE ON SCHEMA doc TO qms_app_role;

CREATE TABLE doc.settings (
  tenant_id                            uuid PRIMARY KEY REFERENCES platform.tenant (id),
  -- Q-036: whether a "no change" periodic revision needs retraining. Set at install; no default on purpose.
  periodic_no_change_requires_training boolean NOT NULL
);

CREATE TABLE doc.template (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id),
  key        text NOT NULL,
  version    integer NOT NULL CHECK (version >= 1),
  sections   jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key, version)
);

CREATE TABLE doc.document_type (
  tenant_id              uuid NOT NULL REFERENCES platform.tenant (id),
  code                   text NOT NULL CHECK (code ~ '^[A-Z]{2,10}$'),
  name                   text NOT NULL,
  numbering_scheme       text NOT NULL,
  uses_department        boolean NOT NULL,
  authoring_mode         text NOT NULL CHECK (authoring_mode IN ('structured', 'file')),
  template_key           text,
  review_interval_months integer NOT NULL CHECK (review_interval_months >= 1),
  review_offset_days     integer NOT NULL DEFAULT 0 CHECK (review_offset_days >= 0),
  PRIMARY KEY (tenant_id, code),
  CHECK (authoring_mode = 'file' OR template_key IS NOT NULL)
);

CREATE TABLE doc.document (
  tenant_id     uuid NOT NULL,
  id            uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  doc_number    text NOT NULL,
  type_code     text NOT NULL,
  title         text NOT NULL,
  department    text,
  owner_user_id uuid,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, doc_number),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, type_code) REFERENCES doc.document_type (tenant_id, code)
);

CREATE TABLE doc.revision (
  tenant_id            uuid NOT NULL,
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id          uuid NOT NULL,
  revision_no          integer NOT NULL CHECK (revision_no >= 0),
  status               text NOT NULL CHECK (status IN ('draft', 'in_review', 'pending_approval', 'approved',
                                                       'effective', 'superseded', 'obsolete', 'withdrawn')),
  change_type          text NOT NULL CHECK (change_type IN ('new', 'substantive', 'periodic_no_change')),
  reason               text,
  changed_sections     text[] NOT NULL DEFAULT '{}',
  template_key         text,
  template_version     integer,
  training_required    boolean NOT NULL,
  effective_date       date,
  revision_due_date    date,
  workflow_instance_id uuid,
  lock_version         integer NOT NULL DEFAULT 1,
  created_by           uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, revision_no),
  FOREIGN KEY (tenant_id, document_id) REFERENCES doc.document (tenant_id, id),
  CHECK (status NOT IN ('approved', 'effective', 'superseded', 'obsolete') OR effective_date IS NOT NULL),
  CHECK (change_type = 'new' OR reason IS NOT NULL)
);
-- DOC-REQ-028: at most one effective revision; DOC-REQ-014: at most one open revision per document.
CREATE UNIQUE INDEX revision_one_effective ON doc.revision (document_id) WHERE status = 'effective';
CREATE UNIQUE INDEX revision_one_open ON doc.revision (document_id)
  WHERE status IN ('draft', 'in_review', 'pending_approval', 'approved');

CREATE TABLE doc.section_content (
  tenant_id      uuid NOT NULL,
  revision_id    uuid NOT NULL REFERENCES doc.revision (id),
  section_key    text NOT NULL,
  content        jsonb,
  not_applicable boolean NOT NULL DEFAULT false,
  PRIMARY KEY (revision_id, section_key),
  CHECK (not_applicable OR content IS NOT NULL)
);

CREATE TABLE doc.link (
  tenant_id          uuid NOT NULL,
  revision_id        uuid NOT NULL REFERENCES doc.revision (id),
  link_type          text NOT NULL CHECK (link_type IN ('annexure', 'reference', 'cross_reference')),
  target_document_id uuid NOT NULL,
  PRIMARY KEY (revision_id, link_type, target_document_id),
  FOREIGN KEY (tenant_id, target_document_id) REFERENCES doc.document (tenant_id, id)
);

-- Content of a revision can only change while it is a draft (also against direct SQL).
CREATE FUNCTION doc.require_draft_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status FROM doc.revision
  WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'only a draft revision can be edited (status %)', v_status USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER section_content_draft_only BEFORE INSERT OR UPDATE OR DELETE ON doc.section_content
  FOR EACH ROW EXECUTE FUNCTION doc.require_draft_revision();
CREATE TRIGGER link_draft_only BEFORE INSERT OR UPDATE OR DELETE ON doc.link
  FOR EACH ROW EXECUTE FUNCTION doc.require_draft_revision();

SELECT kernel.enable_tenant_rls('doc.settings');
SELECT kernel.enable_tenant_rls('doc.template');
SELECT kernel.enable_tenant_rls('doc.document_type');
SELECT kernel.enable_tenant_rls('doc.document');
SELECT kernel.enable_tenant_rls('doc.revision');
SELECT kernel.enable_tenant_rls('doc.section_content');
SELECT kernel.enable_tenant_rls('doc.link');

GRANT SELECT, INSERT, UPDATE ON doc.settings, doc.document_type, doc.document, doc.revision, doc.section_content TO qms_app_role;
GRANT SELECT, INSERT ON doc.template TO qms_app_role;
GRANT SELECT, INSERT, DELETE ON doc.link TO qms_app_role;
