-- doc_0006_files.sql — file-based documents: the uploaded PDF of a revision (DOC-REQ-013).

ALTER TABLE doc.revision
  ADD COLUMN source_file_id uuid,
  ADD COLUMN source_sha256 text CHECK (source_sha256 ~ '^[0-9a-f]{64}$');

-- The file of a revision can only change while it is a draft (also against direct SQL).
CREATE FUNCTION doc.source_file_draft_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND (NEW.source_file_id IS DISTINCT FROM OLD.source_file_id OR NEW.source_sha256 IS DISTINCT FROM OLD.source_sha256) THEN
    RAISE EXCEPTION 'only a draft revision can get a new file' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER revision_source_file_draft_only BEFORE UPDATE OF source_file_id, source_sha256 ON doc.revision
  FOR EACH ROW EXECUTE FUNCTION doc.source_file_draft_only();
