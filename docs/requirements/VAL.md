# VAL — Validation: Requirements (part 1: validated processes and software register)

**Plugin:** VAL · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 4.1.6, 7.5.6, 7.5.7, 7.6; brief M-16 (cycle / process parameters, validation data, sterile
barrier validation, IQ/OQ/PQ report, revalidation schedule and dashboard, block batch release when revalidation is
overdue; roles Validation / Engineering, QA approval); D1 §3.2 (software register with risk class, validation status,
revalidation on change; GAMP 5 / ISO/TR 80002-2 as guidance, to be confirmed) and §3.5 (generic validated-process
register, not sterilization-specific; RGI's sealing, printing, lamination, embossing / stitching are candidates); D2
change 3 (M-16 becomes VAL).

**Open questions (data, not code):** Q-012 which processes are special processes · Q-014 which software is in scope and
the validation procedure · Q-011 7.5.7 scope (EtO outsourced). The plugin validates whatever the tenant registers.

**Later:** this platform's own validation package (vendor deliverable); batch-release gate (OPS consumes the status).

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| VAL-REQ-001 | A VAL admin sets the numbering and the reminder days before revalidation dates. Audited | 7.5.6; brief M-16 | M |
| VAL-REQ-002 | A validated item is registered: kind (special process, sterile barrier system, sterilization process, software), name, description, owner, related equipment, critical parameters with their ranges, optional revalidation interval in months; for software also version, supplier, intended use (QMS, production, measurement) and risk class | 4.1.6, 7.5.6, 7.6; D1 §3.2, §3.5 | M |
| VAL-REQ-003 | Validation evidence is recorded as signed stage records in the current validation cycle: stage (IQ, OQ, PQ, risk assessment, software test), protocol and report references, date, result pass / fail, summary. Records are append-only | 7.5.6 a–g, 4.1.6; brief M-16 | M |
| VAL-REQ-004 | QA (`val.approve`) approves the validation with an e-signature only when every stage required for the item's kind has a passing record in the current cycle (processes: IQ, OQ, PQ; software: risk assessment and software test); approval sets the next revalidation date from the interval, with reminders | 7.5.6, 4.1.6; brief M-16 | M |
| VAL-REQ-005 | Revalidation is triggered with a reason (process, parameter, equipment or software change) by `val.execute`; changing a software item's version triggers it automatically. A trigger starts a new validation cycle | 7.5.6 (revalidation), 4.1.6 (changes); D1 §3.2 | M |
| VAL-REQ-006 | Status per item on a date: validated, revalidation due (past the date), revalidation required (change), not validated, retired. `validationStatus` answers for other modules; the register flags items due within the reminder window | 7.5.6; brief M-16 (block release when overdue) | M |
| VAL-REQ-007 | Validation status runs on a versioned workflow (not validated → validated ↔ revalidation required → retired); retirement needs a reason | CLAUDE.md rule 5; 4.2.5 | M |
| VAL-REQ-008 | History per item; register filters by kind; tenant isolation | 4.2.5 | M |
