# Complaints and reports to authorities

**ISO 13485:** 8.2.1 (feedback), 8.2.2 (complaint handling), 8.2.3 (reporting to regulatory authorities)

## What this module is for
Every customer complaint must be **logged, investigated and answered**, and if it may involve harm or a defect that regulations say must be reported, a **report to the authority** must be made **within the legal deadline**. This module records the complaint, the investigation, the decision whether it is reportable, the report itself with its deadline, and the reply to the customer.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `cus.complaint.close` | Close or cancel complaints (QA) | QA (complaint investigation and closure) (checker) |
| `cus.complaint.investigate` | Investigate complaints and record the customer response (QA) | QA (complaint investigation and closure) (checker) |
| `cus.complaint.log` | Log customer complaints (customer service) | Customer service (complaint logging) (author) |
| `cus.report.submit` | Submit and track regulatory reports (regulatory affairs) | Regulatory affairs (reportability, reports) (approver) |
| `cus.reportability.decide` | Decide reportability (regulatory affairs) | Regulatory affairs (reportability, reports) (approver) |

## Statuses
**Complaint:** `open` → `investigated` → `closed` (or `cancelled`).
**Regulatory report:** `draft` → `submitted` → `acknowledged` → `closed`.

## The flow
1. **Log** (customer service): how it arrived, customer, product, lot, description, the date it **occurred** and the date **we became aware**. Legal deadlines count from the awareness date.
2. **Investigate** (QA, signed): was it investigated; the root-cause method; the **root cause**; whether an outside party was informed; a related CAPA number. A root cause is required to sign.
3. **Decide reportability** (Regulatory Affairs, signed): answer the screening questions (company-set), decide **reportable** or not, write the **rationale**, and choose the report type(s). If reportable, the system **creates the report(s)** with a **due date** from the type's deadline and the awareness date.
4. **Report** (Regulatory Affairs): record when it was submitted, the authority reference and the **proof of submission**; later the acknowledgement and any field safety corrective action (FSCA) taken.
5. **Respond** (QA): record the date and summary of the reply to the customer.
6. **Close** (QA, signed). **Refused while a report is not yet submitted.**

> **Deadlines are not defaults.** The number of days for each report type must come from Regulatory Affairs for each country. The demo uses an example type.

### Complaints list and log form

**Where:** menu **Complaints**

Lists complaints with status and lot, and the form to log a new one. The register also shows reports and their due dates.

**Step by step:**
1. Press **+ Log complaint**, fill the form and save. The complaint gets a number (RGI-CMP-…).

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Received via | choose: {v} | No | How the complaint reached you (phone, e-mail, visit). |
| Customer | text | Yes | The customer's name. |
| Product | text | Yes | The product concerned. |
| Lot / batch | text | No | The production lot or batch number. |
| Complaint | long text | Yes | The related customer complaint. |
| Date of occurrence | date | No | The day the problem actually happened. |
| Date we became aware (deadlines count from this) | date | Yes | The day the company learned of the event. Legal reporting deadlines start from this date. |


### One complaint

**Where:** menu **Complaints**, then open a complaint

Shows the complaint, the investigation, the reportability decision, linked reports, the customer response and history.

**Step by step:**
1. QA: **Investigate** and sign (root cause required).
2. Regulatory Affairs: answer the screening questions, decide, give the rationale, choose report types and sign.
3. QA: record the **customer response**.
4. QA: **Close** and sign.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Investigated? | choose: Yes, No — justify below | No | Whether the cause was investigated. |
| Justification if not investigated | text | No | Why no investigation is needed. |
| Root-cause method | choose: 5-Why, Fishbone, 5M1E, Other | No | Technique used (5-Why, fishbone, and so on). |
| Root cause | text | No | The underlying reason the problem happened, not just the symptom. |
| External party informed (e.g. outsourced sterilizer) | text | No | Whether an outside company (for example the sterilizer) was told about the nonconformance. |
| Related CAPA number | text | No | CAPA (corrective and preventive action) linked to this record. |
| Reportable? | choose: No, Yes | No | Does the law require this event to be reported to an authority? |
| Rationale | long text | Yes | Why the complaint is or is not reportable. Required; kept with your signature. |
| Date | date | Yes | The day you replied to the customer. |
| Summary | text | Yes | What you told the customer. |
| Reason | text | Yes | Why you cancel; required. |
| Report to (if reportable) | tick boxes | No | The authority you must report to, if reportable. |


### One regulatory report

**Where:** open the report from its complaint

Shows the report type, who it goes to, the **due date** and its status, with the submission and acknowledgement forms.

**Step by step:**
1. **Submit:** enter the date, the authority’s reference and the proof (a note or file); sign.
2. **Acknowledge:** record the date the authority confirmed receipt.
3. Record any **FSCA** taken, then close.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Submitted on | date | Yes | Date the report was sent. |
| Authority reference | text | Yes | The case or reference number the regulator gave when you reported. |
| Proof of submission (receipt, e-mail, portal record) | text | Yes | A file or note proving the report was sent to the authority. |
| Acknowledged on | date | Yes | The date the customer or recipient confirmed they received the notice. |
| FSCA taken | long text | Yes | Field Safety Corrective Action: what was done in the field (recall, advisory, product correction). |


## What the system refuses
- Signing an investigation without a root cause.
- Closing a complaint while a required report is not submitted (*not submitted yet*).
- Reportability decided without answering every screening question.
