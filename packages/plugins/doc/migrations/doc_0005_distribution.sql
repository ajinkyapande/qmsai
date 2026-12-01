-- doc_0005_distribution.sql — distribution lists and read acknowledgements (DOC-REQ-051, 052).

-- Q-059: NULL = not decided (people are only informed); 'off' | 'all' | 'when_no_training' (training replaces it).
ALTER TABLE doc.settings ADD COLUMN read_ack_mode text CHECK (read_ack_mode IN ('off', 'all', 'when_no_training'));

CREATE TABLE doc.distribution (
  tenant_id   uuid NOT NULL,
  document_id uuid NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('role', 'user')),
  value       text NOT NULL,
  PRIMARY KEY (document_id, kind, value),
  FOREIGN KEY (tenant_id, document_id) REFERENCES doc.document (tenant_id, id)
);

CREATE TABLE doc.acknowledgement (
  tenant_id       uuid NOT NULL REFERENCES platform.tenant (id),
  revision_id     uuid NOT NULL REFERENCES doc.revision (id),
  user_id         uuid NOT NULL,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'acknowledged', 'cancelled')),
  requested_at    timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  PRIMARY KEY (revision_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES kernel.app_user (tenant_id, id),
  CHECK ((status = 'acknowledged') = (acknowledged_at IS NOT NULL))
);

-- A confirmation is a record: once given it never changes.
CREATE FUNCTION doc.ack_final() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'acknowledged' THEN
    RAISE EXCEPTION 'a read-and-understood confirmation cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER acknowledgement_final BEFORE UPDATE OR DELETE ON doc.acknowledgement
  FOR EACH ROW EXECUTE FUNCTION doc.ack_final();

SELECT kernel.enable_tenant_rls('doc.distribution');
SELECT kernel.enable_tenant_rls('doc.acknowledgement');
GRANT SELECT, INSERT, DELETE ON doc.distribution TO qms_app_role;
GRANT SELECT, INSERT, UPDATE ON doc.acknowledgement TO qms_app_role;
