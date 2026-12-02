# Field reference: every form on every screen

Each table lists the fields of one screen: **Field** (the label you see), **Kind** (what you type or choose), **Needed?** and **Meaning**.

Notes:
- Fields marked *No* in 'Needed?' can stay empty.
- 'Password (e-signature)' fields are real **electronic signatures**: typing your password signs the record, and the system stores who signed, when, and what it meant.
- Small buttons next to a row (Approve, Remove, Resolve) have only a password or a reason; they are explained in the module guide.
- This file was generated from the screens' source, so it lists every labelled field that existed when it was written. If a screen changes, it should be regenerated.


## Document access (administration)

Used by: Document administrator

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Scope | text | No | What is covered. |

## Import existing SOPs (administration)

Used by: Document administrator

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Word file (.docx) | text | Yes | The Word file to import. |
| Signed legacy copy (PDF, optional) | text | No | A scan of the old signed approval page. |
| Document type | choice: {t.code} — {t.name} | No | SOP, form, manual or other. Each type can have its own numbering and approval. |
| Document number (if not in the header) | text | No | Document number to use when the imported file does not contain one. |
| Department (if not in the number) | text | No | Department of the document when its number does not already show it. |
| Title (if not in the header) | text | No | Title to use when the imported file does not contain one. |
| Accepted issues — one per line, code: reason | long text | No | Known problems found while importing old documents that you decide to accept. One line each: a short code, a colon, and why it is acceptable. |
| How legacy approval is evidenced (reason) | text | No | When importing an old, already-approved document: where the original signed approval can be found. |
| Password (e-signature) | password | No | Your password. Entering it signs this step electronically with the meaning “Migrated — legacy approval evidence verified”. The signature is kept with your name, the time and what you signed. |

## Retention rules (administration)

Used by: Document administrator

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Document type | choice: {t.code} — {t.name} | No | SOP, form, manual or other. Each type can have its own numbering and approval. |
| Keep (years) | number | Yes | How many years records of this type must be kept. |
| Counted from | choice: when it stops being current, the effective date | No | The date from which a deadline is counted. |
| Reason (e.g. Quality Manual clause, device lifetime) | text | Yes | Why this keep-period applies, for example the Quality Manual clause. |
| Password (e-signature) | password | No | Your password. Entering it signs this step electronically with the meaning “Retention rule approved”. The signature is kept with your name, the time and what you signed. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |

## QMS scope (administration)

Used by: Document administrator

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Scope statement | long text | Yes | The official sentence describing what the quality system covers. |
| Regulatory roles — one per line, jurisdiction: role | long text | No | Your regulatory role per country, one per line (for example 'EU: manufacturer'). |
| Clauses — one per line, 7.3 / applicable or 7.5.3 / not applicable / justification | long text | No | Which ISO clauses apply to the company. One line per clause: number, 'applicable' or 'not applicable', and the reason if excluded. |
| Quality Manual | choice: —, {m.label} | No | The Quality Manual (top-level description of the system). |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Password (e-signature) | password | No | Your password. Entering it signs this step electronically with the meaning “QMS scope approved”. The signature is kept with your name, the time and what you signed. |

## Users (administration)

Used by: Administrator

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | The name of the item. |
| E-mail | text | Yes | E-mail address used to sign in and to receive notifications. |
| Reason for the change | text | Yes | Why the change is needed. |
| Roles | tick boxes | No | System roles (sets of permissions). |

## One change request

Used by: Initiator, assessors, QA head

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Impact on the QMS (processes, documents, training) | long text | Yes | Which processes, documents and training must change because of this change. |
| Impact on the device and its regulatory status | long text | Yes | Whether the change affects the device's safety, performance or registration. |
| Must a regulatory authority or notified body be notified? | choice: No, Yes | No | Does the law require you to tell a regulator or notified body about this? |
| Comments | text | No | Free-text remarks. |
| Kind | choice: {v} | No | The category of the record. |
| Title | text | Yes | A short name for the record. |
| Document number (optional, e.g. RGI-SOP-QA-003) | text | No | The company's number for the document. Leave empty to get the next number automatically. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Due date | date | Yes | The date by which it must be done. |
| Closure evidence (effectiveness, records) | long text | Yes | Proof that the change worked and is complete. Required before closing a change. |

## Changes (list and raise)

Used by: Change initiator

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Type | choice: Choose…, {t.name} | Yes | The category. |
| Title | text | Yes | A short name for the record. |
| Description of the change | long text | Yes | What exactly is being changed. |
| Reason / justification | long text | Yes | Why the decision was made. |
| Impacted processes and ISO clauses — one per line | long text | No | Processes and ISO clauses touched by the change, one per line. |
| Risk assessment | long text | Yes | Your assessment of the risk of the change (what could go wrong, how bad, how likely). |
| Target implementation date | date | Yes | Date by which the change should be in place. |
| Resources needed | text | No | What is required to carry out the change. |

## Internal communication log

Used by: Management Representative

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Date | date | Yes | The day the event happened or the record applies to. |
| Kind | choice: {v} | No | The category of the record. |
| Subject | text | Yes | What the message or entry is about. |
| Summary / minutes | long text | Yes | Short minutes of what was discussed. |
| Decisions | long text | No | What was decided at the meeting. |
| Reason for the correction | text | Yes | Why the earlier record is being corrected. |
| Participants | tick boxes | No | People who took part. |

## One complaint

Used by: QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Investigated? | choice: Yes, No — justify below | No | Whether the cause was investigated. |
| Justification if not investigated | text | No | Why no investigation is needed. |
| Root-cause method | choice: 5-Why, Fishbone, 5M1E, Other | No | Technique used (5-Why, fishbone, and so on). |
| Root cause | text | No | The underlying reason the problem happened, not just the symptom. |
| External party informed (e.g. outsourced sterilizer) | text | No | Whether an outside company (for example the sterilizer) was told about the nonconformance. |
| Related CAPA number | text | No | CAPA (corrective and preventive action) linked to this record. |
| Reportable? | choice: No, Yes | No | Does the law require this event to be reported to an authority? |
| Rationale | long text | Yes | The reason behind a choice. |
| Date | date | Yes | The day the event happened or the record applies to. |
| Summary | text | Yes | Short statement of what was done and the outcome. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Report to (if reportable) | tick boxes | No | The authority you must report to, if reportable. |

## Complaints (list and log)

Used by: Customer service, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Received via | choice: {v} | No | How the complaint reached you (phone, e-mail, visit). |
| Customer | text | Yes | The customer's name. |
| Product | text | Yes | The product concerned. |
| Lot / batch | text | No | The production lot or batch number. |
| Complaint | long text | Yes | The related customer complaint. |
| Date of occurrence | date | No | The day the problem actually happened. |
| Date we became aware (deadlines count from this) | date | Yes | The day the company learned of the event. Legal reporting deadlines start from this date. |

## Report to an authority

Used by: Regulatory Affairs

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Submitted on | date | Yes | Date the report was sent. |
| Authority reference | text | Yes | The case or reference number the regulator gave when you reported. |
| Proof of submission (receipt, e-mail, portal record) | text | Yes | A file or note proving the report was sent to the authority. |
| Acknowledged on | date | Yes | The date the customer or recipient confirmed they received the notice. |
| FSCA taken | long text | Yes | Field Safety Corrective Action: what was done in the field (recall, advisory, product correction). |

## One design project (design file)

Used by: Project manager, reviewer, approver

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Result | choice: Pass, Fail | No | The outcome (pass or fail, or a measured value). |
| Ref | text | Yes | Short reference code for the item inside the project (IN-1, OUT-1). |
| Type | choice: Functional / performance, Regulatory, Standard, Risk output, Earlier design, Other | No | The category. |
| Source | text | Yes | Where the requirement or information comes from (standard, customer brief, regulation). |
| Requirement | text | Yes | What the design must achieve, in a testable sentence. |
| Document | text | Yes | The controlled document concerned. |
| Description | text | Yes | What it is, in a sentence or two. |
| Acceptance criteria | text | Yes | The pass/fail limit that a test or output must meet, written before testing (for example 'seal strength at least 1.5 N'). |
| Stage | choice: {s.name} | No | The phase (for example IQ/OQ/PQ in validation, or a design stage). |
| Decision | choice: Proceed, Actions required | Yes | The decision taken (approve, reject, proceed, and so on). |
| Findings | text | Yes | What the review or audit found. |
| Input | choice: {i.ref} | No | A design requirement being verified. |
| Method | text | Yes | How the test or measurement is done. |
| Rationale for the sample size | text | Yes | Why that number of samples is enough. ISO asks you to justify it. |
| Protocol | text | Yes | The written test plan that was followed. |
| Report | text | Yes | Reference to the report document. |
| Date | date | Yes | The day the event happened or the record applies to. |
| Summary | text | Yes | Short statement of what was done and the outcome. |
| Representative product | text | Yes | The product used for validation because it stands for the whole family. |
| Why this product | text | Yes | Why this product is representative of the family. |
| Clinical / performance evaluation (optional) | text | No | Reference to the clinical or performance evaluation report supporting that the design works as intended. |
| Item | text | Yes | The thing being recorded (checklist item, transfer item, material). |
| Notes | text | Yes | Free-text remarks. |
| Decision | choice: Approve, Reject | No | The decision taken (approve, reject, proceed, and so on). |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Significance | text | Yes | How important the change is (your own classification). |
| Effect on product already delivered | text | Yes | Whether the change affects products already shipped to customers, and how. |
| Effect on risk | text | Yes | How the change affects risk to patients or users (links to the risk file). |
| Re-verification needed | choice: Yes, No | No | Whether the design change means verification must be repeated. |
| Re-validation needed | choice: No, Yes | No | Whether the design change means validation must be repeated. |
| Change-control number (optional) | text | No | The number of the related change request in the Changes module, if one exists. |
| Covers (approved inputs) | tick boxes | No | Tick the approved design inputs this output satisfies. |
| Participants | tick boxes | No | People who took part. |

## Design projects

Used by: Project manager

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Product or family | text | Yes | The product or product family being designed. |
| Intended use | text | Yes | What the product is meant to be used for. Everything in design is judged against this. |
| Project manager | choice: {u.name} | No | The person who leads the design project. |
| Plan stages (one per line; end a line with * for a design review point) | long text | Yes | The phases of the design project, one per line. A trailing * marks a formal design review. |
| Responsibilities | text | Yes | Who does what in the project. |
| Resources | text | Yes | People, equipment and budget planned. |
| Risk file reference (optional) | text | No | Number of the risk management file for the product. |

## One document (draft, review, approve)

Used by: Author, checker, approver, reviewer

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Effective date | date | No | The day the document or rule starts to apply. |
| Reason | text | No | Why. The system keeps the reason in the audit trail. |
| Password (e-signature) | password | No | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Outcome | choice: No change required, Revision required | Yes | The result or conclusion. |
| Comment (required if a revision is needed) | text | No | Your remark. You must write one if you say the document needs a revision. |
| Change type | choice: Substantive change, Periodic review, no change | No | The kind of change (for example process, equipment, document). Each type decides which departments must assess it. |
| Reason (required) | text | No | Why. You cannot continue without writing it. |
| New owner | choice: {u.name} | No | Person who takes over responsibility. |
| SOP in Word (.docx) | text | Yes | The SOP file in Word format. The system reads its sections into structured fields. |

## External documents (standards, regulations)

Used by: Document controller

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Checked on | date | No | Date the check was done. |
| Outcome | choice: Still the current edition, Newer edition found | No | The result or conclusion. |
| New edition | text | No | The new published edition of an external document. |
| Note | text | No | Free-text remark. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Identifier | text | Yes | The name or code that identifies the item. |
| Edition | text | Yes | Version of an external document (standard, regulation) as published. |
| Source | text | Yes | Where the requirement or information comes from (standard, customer brief, regulation). |
| Title | text | Yes | A short name for the record. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Check every (months) | number | No | How often an interim check of the instrument is due (between calibrations). |
| Last checked | date | No | Date the item was last checked. |
| Used by (distribution) | text | No | Who uses this external document. |

## Documents list

Used by: Everyone who may see documents

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Search effective documents | text | No | Type words to find currently valid documents. |
| Type | choice: {t.code} — {t.name} | No | The category. |
| Department (SOPs) | text | No | Department code used in SOP numbers (RGI-SOP-<DEPT>-NNN). |
| Parent document (forms only) | choice: —, {d.docNumber} {d.title} | No | The SOP that a form belongs to. |
| Title | text | Yes | A short name for the record. |

## One excursion (out-of-limit reading)

Used by: QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Impact on product | long text | Yes | How the problem or change affects the product. |
| Batches affected (time window), or "none" | text | Yes | Which production batches may be affected, or 'none'. Used to decide how far the problem reaches. |
| Actions taken | long text | Yes | What was done in response. Used to show the problem was dealt with. |
| NCR number | text | Yes | Number of the nonconformance report (NCR) that records a problem. |
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically with the meaning “Excursion dispositioned”. The signature is kept with your name, the time and what you signed. |

## Environment monitoring (areas, readings)

Used by: Production, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Parameter | choice: {p.name} | No | A measured quantity (temperature, count, humidity). |
| Value | number | Yes | The measured or entered value. |
| Time | text | Yes | Time of day. |
| Lab report / logger (optional) | text | No | Reference to the lab report or data-logger file with the readings. |
| Person entering | text | Yes | Who is entering the area (checked against open excursions). |

## Environment trend

Used by: Everyone

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| From | date | No | Start of the period or the sender. |
| To | date | No | End of the period or the recipient. |

## One machine or instrument

Used by: Engineering, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Calibration every (months) | number | No | How often the instrument must be calibrated. The next due date is calculated from this. |
| Next calibration due | date | No | Date the next calibration is due. |
| Maintenance every (months) | number | No | How often preventive maintenance is due. |
| Next maintenance due | date | No | Date the next maintenance is due. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Period from | date | Yes | First day of the period covered. |
| Period to | date | Yes | Last day of the period covered. |
| NCR number | text | No | Number of the nonconformance report (NCR) that records a problem. |
| Product / lots affected | long text | Yes | Which products and lots are involved. |
| Conclusion on earlier results | long text | Yes | Your judgement on whether results measured with the instrument since its last good calibration can still be trusted. |
| Date | date | Yes | The day the event happened or the record applies to. |
| Provider (lab or in-house) | text | Yes | Who did the test or calibration. |
| Certificate reference | text | Yes | Number of the calibration certificate from the lab. Proof that calibration was done. |
| As found | choice: Within tolerance, Out of tolerance | No | The instrument's reading BEFORE any adjustment during calibration. Shows how far it had drifted. |
| As left (result after adjustment) | text | Yes | The instrument's reading AFTER adjustment. Shows it is back within tolerance. |
| Notes | text | No | Free-text remarks. |
| Kind | choice: Preventive maintenance, Breakdown | No | The category of the record. |
| Work done / what happened | long text | Yes | What was done during maintenance or what occurred. |
| Root cause (breakdown) | text | No | The underlying reason the equipment broke down. |
| Impact on product (breakdown) | text | No | How the equipment breakdown affects products made or measured. |
| Reason to take out of service | text | Yes | Why the equipment is retired. |

## Equipment register

Used by: Engineering

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | The name of the item. |
| Kind | choice: {v} | No | The category of the record. |
| Location | text | Yes | Where the equipment or area is. |
| Responsible | choice: {u.name} | No | Person responsible. |
| Manufacturer | text | No | Maker of the equipment. |
| Model | text | No | Model name or number of the equipment. |
| Serial number | text | No | Manufacturer's serial number of the equipment. |
| Range (instruments) | text | No | The span the instrument can measure. |
| Required accuracy (instruments) | text | No | How accurate the instrument must be. |
| Traceability | text | No | Whether the record links back to its source. |
| Calibration every (months) | number | No | How often the instrument must be calibrated. The next due date is calculated from this. |
| First calibration due | date | No | Date the first calibration is due for a newly registered instrument. |
| Maintenance every (months) | number | No | How often preventive maintenance is due. |
| First maintenance due | date | No | Date the first maintenance is due for a newly registered machine. |

## One notice or recall

Used by: QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Customer | text | Yes | The customer's name. |
| Contact | text | Yes | Who to reach (name, e-mail or phone). |
| Quantity supplied | text | No | How many units the customer received. |
| Authority / representative | text | Yes | The regulator (for example CDSCO) or the representative you reported to. |
| Notified on | date | Yes | Date the authority or party was told. |
| Reference | text | Yes | A document number or code that points to a source. |
| Issued on | date | Yes | Date the notice was sent out. |
| Effectiveness summary | long text | Yes | Short statement showing the action worked, written when closing. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |

## Advisory notices and recalls (list and raise)

Used by: QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Type | choice: {v} | No | The category. |
| Products | text | Yes | The products concerned. |
| Lots (comma separated) | text | No | Lot numbers concerned, separated by commas. |
| Related complaint | text | No | Complaint linked to this record. |
| Reason | long text | Yes | Why. The system keeps the reason in the audit trail. |
| Action required of customers | long text | Yes | What customers must do on receiving the notice (stop using the product, return it, check stock, and so on). |

## One objective

Used by: Owner

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Period (first day) | date | Yes | First day of the period this value belongs to. |
| Value () | number | Yes | The measured value, in the unit shown. |
| Comment | text | No | Free-text remark. |
| Reason (corrections only) | text | No | Required only when correcting an earlier record; explains the correction. |
| Status | choice: Active, Retired | No | Where the record is in its life. |
| Reason for the change | text | Yes | Why the change is needed. |

## Quality objectives

Used by: Top management

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Reference (e.g. QO-2027-01) | text | Yes | Your code for the objective. |
| Amber band (% of target) | number | No | How close to target counts as 'amber' (warning). Below this percentage the objective is red. |
| Alert after N red periods in a row | number | No | How many consecutive red (off-target) periods trigger an alert to the people named below. |
| Alert holders of permission | text | No | The system permission whose holders get the alert (for example everyone who can approve). |

## Organisation (positions, RACI, MR)

Used by: Top management, MR

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Reason (e.g. annual review, organisation change) | text | Yes | Why the approval is being requested. |
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically with the meaning “Organisation and responsibilities approved”. The signature is kept with your name, the time and what you signed. |
| Person | choice: {u.name} | No | The person concerned. |
| From | date | Yes | Start of the period or the sender. |
| Key (e.g. qa_head) | text | Yes | A short code name for the role; letters and underscores only. |
| Title | text | Yes | A short name for the record. |
| Department | text | No | The department concerned (for example QA, SCM, Production). |
| Reports to | choice: — top —, {p.title} | No | The position this position reports to (organisation chart). |
| Key (e.g. change_control) | text | Yes | A short code name for the setting; letters and underscores only. |
| Name | text | Yes | The name of the item. |
| Process | choice: {p.name} | No | The production or quality process concerned. |
| Holders | tick boxes | No | People who currently hold the permission or role. |
| System roles this position needs | tick boxes | No | What the system should let a person in this position do. |

## Quality policy

Used by: Top management

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Policy statement | long text | Yes | The text of the quality policy approved by top management. |
| Review due (optional) | date | No | Date the next review is due. |
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically with the meaning “Quality policy approved”. The signature is kept with your name, the time and what you signed. |

## One batch record (device history)

Used by: Operator, QA, dispatch

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Equipment used | text | Yes | The register number of the machine or instrument used. The system refuses equipment that is unknown or not calibrated. |
| Notes | text | No | Free-text remarks. |
| Material lot | text | Yes | The supplier's lot number of a raw material used in the batch. Gives traceability. |
| Item | text | Yes | The thing being recorded (checklist item, transfer item, material). |
| Quantity | number | Yes | How many units. |
| Unit | text | Yes | The unit of measure (pcs, kg, N, C). |
| Produced () | number | Yes | Number of units produced in the batch. |
| Rejected () | number | Yes | Number of units rejected in the batch. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Customer | text | Yes | The customer's name. |
| Shipped on | date | Yes | Date the goods were shipped. |
| Invoice / delivery note | text | No | Document number proving what was shipped to the customer. |

## Production (batches, lots)

Used by: Planner, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Product | choice: {p.name} | No | The product concerned. |
| Planned quantity | number | Yes | How many units the batch should produce. |
| Unit | text | Yes | The unit of measure (pcs, kg, N, C). |

## My profile

Used by: Everyone

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Display name | text | Yes | How your name appears to colleagues and on signatures. |
| Current password | password | Yes | Your present password, asked before you may change it. |
| New password (at least  characters) | password | Yes | Your new password. The system enforces a minimum length. |
| Repeat the new password | password | Yes | Type the new password again to avoid typing errors. |

## One internal audit

Used by: Auditor, auditee

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Question | text | Yes | A question in the question bank used for training tests. |
| Reference (clause or document number) | text | No | The clause or document the item refers to. |
| Grade | choice: Observation, Minor NC, Major NC | No | Severity or quality grade of the finding or result. |
| Finding | long text | Yes | What the auditor observed that does not meet the requirement. |
| Reference | text | No | A document number or code that points to a source. |
| Summary | long text | Yes | Short statement of what was done and the outcome. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |

## Internal audits (plan)

Used by: Audit lead

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Title | text | Yes | A short name for the record. |
| Type | choice: Planned, For cause | No | The category. |
| Planned date | date | Yes | The day it is planned to happen. |
| Scope (processes, areas) | text | Yes | Processes and areas covered by the audit. |
| ISO clauses (comma separated) | text | No | ISO 13485 clause numbers this relates to, separated by commas. |
| Auditor (qualified) | choice: {u.name} | No | The person who audits. Must be a qualified auditor and cannot audit their own work. |
| Auditee department | text | Yes | The department being audited. |
| Auditees (the auditor cannot be one of them) | tick boxes | No | The people whose work is audited. The system refuses an auditor who is also an auditee (independence). |

## One corrective/preventive action (CAPA)

Used by: QA, action owner

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Method | choice: {v} | No | How the test or measurement is done. |
| Root cause | long text | Yes | The underlying reason the problem happened, not just the symptom. |
| Action | text | Yes | What must be done. Short description of the task. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Due date | date | Yes | The date by which it must be done. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Date of the effectiveness check | date | Yes | When you will check that the corrective action really worked. |
| Evidence of effectiveness | long text | Yes | Proof the corrective action worked (test results, fewer complaints, audit result). |
| Why not effective | text | Yes | If the action did not work, why not. |

## One nonconformance (NCR)

Used by: QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Investigation needed? | choice: Yes, No | No | Whether the nonconformance needs a root-cause investigation. If 'No', you must justify. |
| Note (justify if no investigation) | text | No | Remark. If you decide not to investigate, say why. |
| External party to notify (e.g. supplier), if any | text | No | Which outside company must be informed, if any. |
| Customer notification assessment | text | Yes | Your decision on whether customers must be told, and why. |
| Field action assessment | text | Yes | Your decision on whether action in the field (recall, advisory) is needed. |
| Decision | choice: {v} | No | The decision taken (approve, reject, proceed, and so on). |
| Justification (required for a concession) | text | No | Why it is acceptable to use the product despite the nonconformance. |
| Concession: regulatory requirements are met? | choice: No / not applicable, Yes, confirmed | No | Confirm that using a nonconforming product 'as is' still meets all regulatory requirements. Required for a concession. |
| Rework: approved procedure (document number) | text | No | The approved SOP to follow when reworking nonconforming product. |
| Result | text | Yes | The outcome (pass or fail, or a measured value). |
| Passed? | choice: Passed, Failed | No | Whether the check passed. |
| Kind | choice: Corrective, Preventive | No | The category of the record. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Department | text | No | The department concerned (for example QA, SCM, Production). |
| Problem statement | long text | Yes | A clear description of the problem to be solved. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |

## NCR and CAPA (list and raise)

Used by: Anyone raising; QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| What is wrong | long text | Yes | What does not meet the requirement. |
| Stage | choice: {v} | No | The phase (for example IQ/OQ/PQ in validation, or a design stage). |
| Product | text | Yes | The product concerned. |
| Lot / batch | text | No | The production lot or batch number. |
| Quantity | text | No | How many units. |
| Department | text | No | The department concerned (for example QA, SCM, Production). |
| Severity | choice: {v.name} | No | How serious the nonconformance is. The scale is set by the company. |
| Supplier (if supplier-related) | text | No | The supplier involved, if the problem is supplier-related. |
| Kind | choice: Corrective, Preventive | No | The category of the record. |
| Source | choice: Complaint, Audit, Data analysis, Other | No | Where the requirement or information comes from (standard, customer brief, regulation). |
| Source reference | text | No | Document or clause the source points to. |
| Problem statement | long text | Yes | A clear description of the problem to be solved. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |

## One management review

Used by: MR, chair

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Action | text | Yes | What must be done. Short description of the task. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Due | date | Yes | The date by which it must be done. |
| Output | choice: {k}) {v} | No | A design result (specification, drawing, procedure). |
| Decision | text | Yes | The decision taken (approve, reject, proceed, and so on). |
| Minutes | long text | Yes | Written record of what was discussed and decided. |
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically with the meaning “Management review minutes approved”. The signature is kept with your name, the time and what you signed. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |

## Management reviews (plan)

Used by: Management Representative

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Title | text | Yes | A short name for the record. |
| Meeting date | date | Yes | Date of the meeting. |
| Period from | date | Yes | First day of the period covered. |
| Period to | date | Yes | Last day of the period covered. |
| Chair (top management) | choice: {u.name} | No | The senior person who leads the management review and signs its minutes. |
| Attendees | tick boxes | No | People present at the meeting. |

## One supplier

Used by: Purchase, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Request approval for | choice: {sc.name}{sc.outsourced ? " (outsourced)" : ""} | No | What you are asking top management to approve. |
| Effective from | date | Yes | The day the rule starts to apply. |
| Review outcome | text | Yes | Result of the review: no change needed or a revision needed. |
| Reason to terminate | text | Yes | Why the supplier relationship or agreement ends. |
| Title | text | Yes | A short name for the record. |
| Reference (signed document no.) | text | Yes | Number of the signed document that evidences the item. |
| Period (e.g. FY 2026-27) | text | Yes | The time span the objective or review covers. |
| Score for each criterion (0 to 100) | number | Yes | One score per evaluation criterion. The weight of each criterion (set by the company) is shown beside it; the weighted total is the supplier score. |
| Outcome (no thresholds configured) | choice: Acceptable, Conditional, Unacceptable | No | The result in your own words, because no numeric thresholds are set yet. |
| Comments | text | No | Free-text remarks. |
| Name | text | Yes | The name of the item. |
| SAP code | text | No | The item or vendor code in SAP. |
| Contact | text | No | Who to reach (name, e-mail or phone). |
| Class | choice: —, {k.code} · {k.name} | No | The risk class (A, B or C) of the supplier. It decides how strict the controls are. |
| Why this class | text | No | The reason for the risk class given to the supplier. |
| Covers | tick boxes | No | Which design inputs this output satisfies. Gives traceability. |

## Suppliers (list and register)

Used by: Purchase, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | The name of the item. |
| SAP Business Partner code | text | No | The supplier's code in SAP, to link the quality record to the SAP vendor. |
| Contact | text | No | Who to reach (name, e-mail or phone). |
| Class | choice: — later —, {k.code} · {k.name} | No | The risk class (A, B or C) of the supplier. It decides how strict the controls are. |
| Why this class | text | No | The reason for the risk class given to the supplier. |

## Training assessment

Used by: Trainee

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | No | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| {q.position} {q.text} ({q.marks} marks) | tick boxes | No | Each question of the test is shown with its marks. Answer true/false or fill in the blank. The system marks it and keeps every attempt. |

## My training

Used by: Trainees and trainers

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | No | Your password. Entering it signs this step electronically with the meaning “Training verified”. The signature is kept with your name, the time and what you signed. |

## One validated process or software

Used by: Validation, QA

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | password | Yes | Your password. Entering it signs this step electronically. The signature is kept with your name, the time and what you signed. |
| Stage | choice: {STAGE[s]} | No | The phase (for example IQ/OQ/PQ in validation, or a design stage). |
| Protocol reference | text | Yes | Document number of the test plan. |
| Report reference | text | Yes | Document number of the report. |
| Date | date | Yes | The day the event happened or the record applies to. |
| Result | choice: Pass, Fail | No | The outcome (pass or fail, or a measured value). |
| Summary | long text | Yes | Short statement of what was done and the outcome. |
| Reason for revalidation (process, parameter or equipment change) | text | Yes | What changed that requires validation again. |
| New version | text | Yes | The new software version number. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |

## Validation register

Used by: Validation, Engineering

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| Kind | choice: {v} | No | The category of the record. |
| Name | text | Yes | The name of the item. |
| Owner | choice: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Revalidate every (months) | number | No | How often the validated process must be proven again. |
| Description | long text | Yes | What it is, in a sentence or two. |
| Equipment (numbers, comma separated) | text | No | Equipment numbers used, separated by commas (for example RGI-EQ-001, RGI-EQ-002). |
| Critical parameters — one per line: name / range | long text | No | The settings that must stay within limits for the process to be valid. One per line as 'name | range', e.g. 'Seal temperature | 165-175 C'. |
| Version | text | No | Version of the document or software. |
| Supplier | text | No | The supplier concerned. |
| Used for | choice: —, {v} | No | What the equipment is used for. |
| Risk class | text | No | How risky the software or item is; decides how much validation it needs. |
| Software only | tick boxes | No | Show only software items. |

## Forgot password

Used by: Everyone

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| E-mail | text | Yes | E-mail address used to sign in and to receive notifications. |

## Sign in

Used by: Everyone

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| E-mail | text | Yes | E-mail address used to sign in and to receive notifications. |
| Password | password | Yes | Your password. Required to confirm it is really you. |

## Reset password

Used by: Everyone

| Field | Kind | Needed? | Meaning |
|---|---|---|---|
| New password (at least 12 characters) | password | Yes | Your new password, at least 12 characters. |
| Repeat the password | password | Yes | Type the password again to avoid typing errors. |
