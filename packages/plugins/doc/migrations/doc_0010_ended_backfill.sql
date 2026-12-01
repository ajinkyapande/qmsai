-- doc_0010_ended_backfill.sql — revisions that stopped being current before doc_0009 get their end date (DOC-REQ-081):
-- the effective date of the revision that replaced them, else the date of this migration.

UPDATE doc.revision r
   SET ended_on = coalesce(
         (SELECT min(n.effective_date) FROM doc.revision n
           WHERE n.document_id = r.document_id AND n.revision_no > r.revision_no AND n.effective_date IS NOT NULL),
         current_date)
 WHERE r.status IN ('superseded', 'obsolete', 'withdrawn') AND r.ended_on IS NULL;
