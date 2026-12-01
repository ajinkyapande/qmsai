# CUS — Customer & Post-market: Requirements (part 1: complaints and regulatory reporting)

**Plugin:** CUS · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 8.2.1–8.2.3; brief M-20 (complaints) and M-21 (regulatory / vigilance reporting); D1 gap
analysis rows 8.2.1–8.2.3, 7.2.3; D2 (CUS owns complaints, regulatory reporting with configurable timelines, advisory
notices / recall).

**Open questions (tenant settings without defaults):** Q-017 jurisdictions, report types and deadlines (the brief's
"10/15/30 days" is not hard-coded) · reportability screening questions (brief: "decision tree per applicable
regulation", content not given) · Q-022 advisory notices (part 2) · Q-018 post-market surveillance (later).

**Later:** advisory notice / recall (part 2); lot / DHR pull-in (needs OPS); automatic CAPA through an event to QEV;
customer response letter template; trend charts.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| CUS-REQ-001 | A CUS admin sets the numbering schemes for complaints and regulatory reports, the reportability screening questions, and the jurisdictions with their report types and deadlines in days from awareness. Audited | 8.2.3; brief M-21; Q-017 | M |
| CUS-REQ-002 | Customer service (`cus.complaint.log`) logs a numbered complaint: channel, customer, product, lot/batch, description, date of occurrence and date the company became aware. QA is notified | 8.2.2; brief M-20 | M |
| CUS-REQ-003 | QA (`cus.complaint.investigate`) records the investigation, signed: whether investigated (justification if not), root-cause method and cause, external party informed (e.g. outsourced sterilizer) and the related CAPA number | 8.2.2 a–f; D1 8.2.2; brief M-20 | M |
| CUS-REQ-004 | Regulatory affairs (`cus.reportability.decide`) answers the screening questions and records a signed reportability decision with rationale; a reportable complaint creates a regulatory report per chosen jurisdiction and type with its deadline counted from the awareness date | 8.2.3; brief M-20, M-21 | M |
| CUS-REQ-005 | Regulatory reports run on a versioned workflow: draft → submitted (signed, submission date, authority reference, proof) → acknowledged → closed. Overdue reports are flagged and reminders sent; a field safety corrective action can be recorded | 8.2.3; brief M-21 | M |
| CUS-REQ-006 | QA (`cus.complaint.close`) closes the complaint with a signature only when it was investigated (or justified), the reportability decision exists, every report is submitted and the response to the customer is recorded. Closed complaints cannot be changed | 8.2.2, 8.2.3; brief M-20 | M |
| CUS-REQ-007 | Complaint and report registers (by product, status, overdue), "my customer tasks", history per record, tenant isolation; events `cus.complaint.closed`, `cus.report.submitted` | 8.2.2, 8.4; brief M-20 | M |

## Part 2: advisory notices and recall (ISO 13485 8.3.3, 7.2.3 d, 8.2.3)

Sources: D1 §3.7 (advisory-notice / recall workflow "capable of being put into effect at any time", distribution list,
customer notification and acknowledgement tracking, effectiveness / closure, notification of the authorized
representative / competent authority — QM p74); brief M-21 (FSCA record). Who may authorize a notice, and whether mock
recalls are performed, is Q-022: authorization is a permission the tenant assigns; mock recalls are a notice type.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| CUS-REQ-010 | Holders of `cus.notice.raise` raise a numbered notice at any time: type (advisory notice, recall, field safety notice, mock recall), reason, affected products and lots, action required of customers, optional complaint reference. It works without any other module | 8.3.3, 7.2.3 d; D1 §3.7 | M |
| CUS-REQ-011 | The distribution list (customer, contact, quantity supplied) is kept on the notice while it is a draft; traceability can fill it later (OPS) | 8.3.3; D1 §3.7 | M |
| CUS-REQ-012 | The notice is approved with an e-signature by a holder of `cus.notice.approve` (Q-022) and then issued with an e-signature and issue date; both need at least one recipient | 8.3.3, 4.2.5 | M |
| CUS-REQ-013 | After issue each recipient's acknowledgement (date and response) or a justification why none can be obtained is recorded, and each authority notified (authority, date, reference) | 8.3.3, 8.2.3, 7.2.3 d; D1 §3.7 | M |
| CUS-REQ-014 | The notice is closed with an effectiveness summary and an e-signature only when every recipient is acknowledged or justified; closed notices cannot be changed. Register shows acknowledgement progress | 8.3.3; D1 §3.7 | M |
