# QEV — Quality Events: Requirements (part 1: nonconformance and CAPA)

**Plugin:** QEV · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 8.3.1–8.3.4, 8.5.2, 8.5.3; brief M-24 (NCR) and M-26 (CAPA); D1 gap analysis rows 8.3.1–8.3.4,
8.5.2, 8.5.3; D2 (QEV owns NC, deviations, CAPA, internal audit; lot status is a kernel service).

**Open questions (tenant settings without defaults):** Q-023 (which CAPA SOP applies to which trigger; fixed
effectiveness-check delay) · severity classes and who may disposition them (brief: "severity/value matrix", values not
given) · Q-022 advisory notices (CUS, later).

**Later:** internal audit (part 2); automatic lot hold (needs the kernel lot-status service); auto-raise from
complaints and data analysis (CUS, MGT); NC trend charts.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| QEV-REQ-001 | A QEV admin sets the numbering schemes for NCRs and CAPAs, the severity classes (each with the permission needed to disposition it and whether a CAPA is mandatory) and the optional effectiveness-check delay in days. Audited | 8.3.1, 8.5.2; brief M-24, M-26; Q-023 | M |
| QEV-REQ-002 | Anyone with `qev.nc.raise` raises a numbered NCR: description, stage (incoming, in-process, finished goods, post-delivery), product and lot/batch reference, quantity, department, severity, and an optional supplier reference | 8.3.1; brief M-24 | M |
| QEV-REQ-003 | QA records the evaluation: whether an investigation is needed (with justification if not), and whether an external party (e.g. the supplier) must be notified and whom. For post-delivery NCs, the customer-notification and field-action assessment is mandatory | 8.3.1, 8.3.3; D1 8.3.1, 8.3.3 | M |
| QEV-REQ-004 | The disposition (use as is / concession, rework, reject, return to supplier) is e-signed by a holder of the severity's disposition permission. Concession needs a justification and confirmation that regulatory requirements are met; rework needs the approved procedure (document number) and, before closure, a recorded re-verification against the original acceptance criteria | 8.3.2, 8.3.4; D1 8.3.2 | M |
| QEV-REQ-005 | NCR closure is e-signed by QA; it is blocked while a mandatory CAPA is missing or a rework has no re-verification. Closed NCRs cannot be changed | 8.3.1, 8.3.4; brief M-24 | M |
| QEV-REQ-006 | A numbered CAPA (corrective or preventive) is raised manually or from an NCR (linked), with source type and reference, problem statement, severity, department and owner | 8.5.2, 8.5.3; brief M-26 | M |
| QEV-REQ-007 | CAPA workflow (versioned data): investigation → plan review → implementation → effectiveness → closure review → closed, or cancelled. The plan cannot be submitted without a root-cause analysis (method and root cause) and at least one action; QA approves or returns the plan (signed). Actions have owners, due dates and reminders and are completed with evidence | 8.5.2 a–f; brief M-26 | M |
| QEV-REQ-008 | When every action is done the effectiveness check is scheduled (tenant delay, or a date set by QA); it cannot be recorded before that date. "Effective" (signed by QA) goes to closure review; "not effective" re-opens the CAPA to investigation with a reason and notifies the owner. The QA Head signs the closure; closed CAPAs cannot be changed | 8.5.2 f; brief M-26 | M |
| QEV-REQ-009 | NCR and CAPA registers with status and overdue flags, "my quality tasks", audit trail per record; tenant isolation; events `qev.nc.closed`, `qev.capa.closed` | 8.4, 4.2.5; brief M-24, M-26 | M |

## Part 2: internal audit (brief M-22; ISO 13485 8.2.4)

Sources: brief M-22 (scope, clause/process reference, auditor, auditee, checklist; findings Observation / Minor NC /
Major NC routed to CAPA; closure after CAPA; annual programme status); D1 8.2.4 (programme, auditors not auditing
their own work, follow-up verification; RGI audits every three months, QM p71 — frequency Q-024, so not enforced);
D1 §3.11 (independence as a configurable segregation-of-duties rule, Q-030).

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| QEV-REQ-010 | The QA Head (`qev.audit.manage`) plans audits in the programme: numbered, title, type (planned / for cause), scope (processes and ISO clauses), planned date, lead auditor (holder of `qev.audit.perform`), auditee department and auditees | 8.2.4; brief M-22 | M |
| QEV-REQ-011 | An auditor never audits their own work: the auditor cannot be an auditee, and starting the audit requires the auditor's e-signed declaration of independence | 8.2.4; D1 §3.11; Q-030 | M |
| QEV-REQ-012 | The audit checklist (question and reference, e.g. clause or document number) is prepared before or during the audit; each item is answered (conforms, observation, minor NC, major NC) with evidence | 8.2.4; brief M-22 | M |
| QEV-REQ-013 | Findings (observation, minor NC, major NC) with description and reference; issuing the signed audit report raises a CAPA for every minor or major NC (source audit, owner = first auditee) and notifies the auditees | 8.2.4, 8.5.2; brief M-22 | M |
| QEV-REQ-014 | Audit workflow: planned → in progress → reported → closed, or cancelled from planned with a reason. The QA Head signs the closure only when every CAPA raised from the audit is closed (follow-up verification) | 8.2.4; brief M-22 | M |
| QEV-REQ-015 | Audit programme view per year: planned date, status, overdue (planned date passed, not started), findings by grade and open CAPAs | 8.2.4, 5.6.2; brief M-22 | M |

## Part 3: lot hold from a nonconformance (kernel lot status; D2 change 4, brief M-24)

Brief M-24: "auto-hold / quarantine the affected batch status system-wide upon NC creation". The kernel keeps lot status
and holds (KER-REQ-210…213); QEV decides.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| QEV-REQ-016 | Raising an NCR whose lot reference matches a registered lot places a hold on that lot (source `qev.nc`, the NCR number); a lot that is already rejected is not held. Closing the NCR lifts the hold, and a disposition of reject or return to supplier also rejects the lot; cancelling the NCR lifts the hold. The NCR shows the lot's status and whether it is on hold | 8.3.1, 7.5.8; brief M-24 | M |
