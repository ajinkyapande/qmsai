# PEO — Training & Competence: Requirements

**Plugin:** PEO · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-11-30. Not approved.
**Build status:** see docs/validation/RTM.md.
**Sources:** ISO 13485:2016 6.2; Quality Manual RGI-QM-001 p47 (SOPs effective after training), p56 (competency
matrix); form RGI-SOP-QA-002-F03-00 Training Assessment Record and its defects T-1…T-7 (D1B §2.9); brief M-08.

**Conventions:** as in [DOC.md](DOC.md). IDs `PEO-REQ-NNN` are never reused; tests carry `@req("PEO-REQ-NNN")`.
Values the sources do not give (pass mark Q-001, training vs effective date Q-040, retakes Q-001) are **tenant
settings with no built-in default**: PEO assigns and grades nothing until the tenant has configured them.

**Interfaces:** PEO never imports DOC. It learns about revisions from DOC events (`doc.revision.approved`,
`.effective`, `.superseded`, `.obsoleted`) and keeps its own copy of the facts it needs. It answers DOC through the
gate `doc.revision.make_effective` and offers `trainingStatus` (the TrainingStatusProvider port) to later plugins.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| PEO-REQ-001 | A PEO admin configures training per tenant: when training is assigned (on **approval** or on **effectivity** of a revision, Q-040), whether a revision may become effective only after its training is complete (QM p47), the **pass mark** in percent (Q-001), the maximum number of attempts (or unlimited, Q-001), days allowed to complete training, and reminder offsets. Audited. Until configured, nothing is assigned or graded | 6.2; QM p47; Q-001, Q-040 | M |
| PEO-REQ-002 | Training matrix: for a document type and a department (or every department) the tenant lists the roles whose holders must be trained. Changes are audited | 6.2(a); QM p56; Q-060 | M |
| PEO-REQ-010 | When a revision that requires training reaches the configured point (approved or effective), every active user holding a matrix role gets exactly one training assignment for that revision, with a due date and a kernel due item (reminders). Redelivered events create no duplicates | 6.2(b), 6.2(e) | M |
| PEO-REQ-011 | A reconcile job assigns training that is missing, e.g. for a user given a matrix role later, a matrix change, or a configuration made after the event | 6.2; brief M-08 (role change) | M |
| PEO-REQ-012 | When a revision is superseded or made obsolete, its open assignments are cancelled with their due items; completed training records are kept | 6.2(e); 4.2.5 | M |
| PEO-REQ-020 | A trainer keeps a question bank per revision: true/false questions with their key, and fill-in questions with accepted answers, each with marks. A true/false question without a key (T-1), a fill-in question without an accepted answer, and duplicate question text (T-4) are refused. The bank can be copied from the previous revision. It cannot change once someone has attempted it | 6.2(c); QA-002-F03; D1B T-1, T-4 | M |
| PEO-REQ-021 | A trainee takes the assessment of their own assignment and signs it ("Trained — assessment submitted"). The answer key is never shown to trainees (T-3). Grading is automatic (true/false exact; fill-in ignoring case and extra spaces). Each attempt keeps the revision, attempt number, answers, score, percentage, pass mark used and pass/fail (T-5, T-6), and cannot be changed. Further attempts are refused after a pass, when the attempt limit is reached, or when the assignment is not open | 6.2(c), 6.2(e); D1B T-3, T-5, T-6; Q-001, Q-039 | M |
| PEO-REQ-022 | If a revision has no question bank, the trainee completes training with a signed "Read and understood" acknowledgement | 6.2(d); Q-059 | M |
| PEO-REQ-023 | A trainer verifies a passed attempt (or an acknowledgement) with an e-signature ("Training verified"). Trainees cannot verify their own training. Verification completes the assignment, closes its due item and publishes `peo.training.completed`. Verifications cannot be changed | 6.2(e); QA-002-F03 (trainer signature); Q-061 | M |
| PEO-REQ-030 | PEO checks the gate `doc.revision.make_effective`: when the tenant requires training before effectivity, the gate fails while any user who must be trained on that revision has not completed training, and says who. `trainingStatus` tells whether a user is trained on a document's current revision | 6.2; QM p47; DOC-REQ-027 | M |
| PEO-REQ-040 | Lists: a user's open training (with due dates and status), training waiting for verification (for trainers), and the training record of a revision (who, when, score, verified by) | 6.2(e) | M |
| PEO-REQ-041 | People are notified in the app and by e-mail: a trainee when training is assigned (with the due date) and when it is verified; trainers (never the trainee) when training passes or is acknowledged and waits for verification. No repeat notifications on redelivery; titles carry document number and revision only | 6.2; 5.5.3; user request 2026-12-01 | M |
| PEO-REQ-050 | Every PEO table is tenant-isolated (RLS); every PEO action checks its permission (`peo.admin`, `peo.assessment.author`, `peo.training.verify`) and is audited | CLAUDE.md multi-tenancy; 4.2.5 | M |

## Open questions (docs/analysis/questions-for-head-of-quality.md)
Q-001 (pass mark, retakes, trainers) · Q-035 (block access when training is overdue: not built) · Q-039 (answer keys)
· Q-040 (training before or after the effective date) · Q-059 (read-and-understood) · Q-060 (who must train on which
SOP: role + department matrix?) · Q-061 (may a trainer verify their own training? built: no).
