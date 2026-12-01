-- doc_0003_pdf.sql — PDF layout settings and the stored approved PDF of each revision (DOC-REQ-054, 060..062).

ALTER TABLE doc.settings
  ADD COLUMN company_name text,
  ADD COLUMN confidentiality_note text;

ALTER TABLE doc.document_type ADD COLUMN layout_form_number text;

ALTER TABLE doc.revision
  ADD COLUMN pdf_file_id uuid,
  ADD COLUMN pdf_sha256 text CHECK (pdf_sha256 ~ '^[0-9a-f]{64}$');

-- DOC-REQ-061: the approved PDF is stored once; it can never be swapped or re-rendered silently.
CREATE FUNCTION doc.pdf_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.pdf_file_id IS NOT NULL AND (NEW.pdf_file_id IS DISTINCT FROM OLD.pdf_file_id OR NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256) THEN
    RAISE EXCEPTION 'the approved PDF of a revision cannot be replaced' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER revision_pdf_once BEFORE UPDATE OF pdf_file_id, pdf_sha256 ON doc.revision
  FOR EACH ROW EXECUTE FUNCTION doc.pdf_once();
