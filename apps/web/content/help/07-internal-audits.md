# Internal audits

**ISO 13485:** 8.2.4

## What this module is for
Internal audits check, on a plan, that the company does what its procedures say. An audit has a scope, a **qualified auditor**, the people audited (**auditees**), a checklist, findings, and a signed report. Findings that are nonconformities lead to CAPAs.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `qev.audit.manage` | Plan the audit programme and close audits (QA Head) | QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.audit.perform` | Conduct internal audits (qualified auditor) | Internal auditor (qualified) (reviewer) |

## Statuses
`planned` → `in progress` → `reported` → `closed` (or `cancelled`).

## The flow
1. **Plan** (QA Head): title, kind (planned or unplanned), date, scope, ISO clauses, **auditor**, auditee department and **auditees**. The system **refuses an auditor who is also an auditee** (independence).
2. **Start** (auditor, signed): the signature is a declaration that you are independent of the area audited.
3. **Checklist:** add questions (with a clause or document reference). Answer each with a result (conforms, observation, minor NC, major NC) and the evidence.
4. **Findings:** record each finding with a **grade**: *observation*, *minor NC* or *major NC*.
5. **Report** (auditor, signed): every checklist item must be answered. The report **raises a CAPA for each minor or major NC** automatically.
6. **Close** (QA Head, signed): refused until those CAPAs are closed.

### Audit programme

**Where:** menu **Internal audits**

The year’s audits with status and findings, and the form to plan one.

**Step by step:**
1. Press **+ Plan audit** (QA Head), fill the form and tick the auditees.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Title | text | Yes | A short name for the audit. |
| Type | choose: Planned, For cause | No | Planned (in the programme) or unplanned (for a reason such as an incident). |
| Planned date | date | Yes | The day it is planned to happen. |
| Scope (processes, areas) | text | Yes | Processes and areas covered by the audit. |
| ISO clauses (comma separated) | text | No | ISO 13485 clause numbers this relates to, separated by commas. |
| Auditor (qualified) | choose: {u.name} | No | The person who audits. Must be a qualified auditor and cannot audit their own work. |
| Auditee department | text | Yes | The department being audited. |
| Auditees (the auditor cannot be one of them) | tick boxes | No | The people whose work is audited. The system refuses an auditor who is also an auditee (independence). |


### One audit

**Where:** menu **Internal audits**, then open an audit

Shows the scope, the checklist and its answers, the findings, and the forms for the current status.

**Step by step:**
1. Auditor: **Start** and sign the independence declaration.
2. Add checklist questions and answer them with evidence.
3. Record findings with a grade.
4. **Issue report** and sign; CAPAs are raised.
5. QA Head: **Close** when the CAPAs are closed.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Question | text | Yes | A question in the question bank used for training tests. |
| Reference (clause or document number) | text | No | The clause or document the item refers to. |
| Grade | choose: Observation, Minor NC, Major NC | No | Severity or quality grade of the finding or result. |
| Finding | long text | Yes | What the auditor observed that does not meet the requirement. |
| Reference | text | No | Clause or document number the finding relates to. |
| Summary | long text | Yes | The conclusion of the audit in a few sentences. |
| Reason | text | Yes | Why you cancel; required. |


## What the system refuses
- An auditor listed as an auditee (*cannot be an auditee*).
- Issuing the report with unanswered checklist items.
- Closing the audit while its CAPAs are open (*not closed yet*).
