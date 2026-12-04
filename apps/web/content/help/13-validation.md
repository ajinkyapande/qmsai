# Validation

**ISO 13485:** 4.1.6 (software in the QMS), 7.5.6 (validation of production processes), 7.5.7 (sterile barrier and sterilization processes)

## What this module is for
Some results cannot be fully checked afterwards (a seal, a printed label, a sterilization cycle). These processes, and software used in quality or production, must be **proven to work (validated)** before use and again after change or after a set time. This module is the **register of validated processes and software**, with the evidence for each.

## Key ideas
- **Kinds:** special process, sterile barrier system, sterilization process, software.
- **Stages:** processes need **IQ** (installation), **OQ** (operation) and **PQ** (performance) records. Software needs a **risk assessment** and a **software test**.
- **Cycle:** each validation round. A change starts a new cycle.
- **Revalidation:** after an interval (reminders go to the owner) or after a change (a new software version triggers it).
- Other modules ask "is this validated today?" before allowing a step that depends on it.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `val.admin` | Configure validation numbering and reminders | Validation administrator (controller) |
| `val.approve` | Approve validations (QA) | QA (validation approval) (approver) |
| `val.execute` | Record signed validation stages and trigger revalidation (Validation / Engineering) | Validation / engineering (reviewer) |
| `val.manage` | Register validated processes and software, change versions, retire (Validation / Engineering) | Validation / engineering (reviewer) |

## Statuses
`not validated` → `validated` ↔ `revalidation required` → `retired` (final).

## The flow
1. **Register** (validation/engineering): kind, name, description, owner, equipment, **critical parameters** (name and range), revalidation interval, and for software the version, supplier, intended use and risk class.
2. **Record each required stage** (signed): protocol and report references, date, result and summary.
3. **Approve** (QA, signed). **Refused until every required stage has a passing record in the current cycle.** The next revalidation date is set from the interval.
4. **Change:** record a **new software version** (it triggers revalidation automatically) or trigger **revalidation** with a reason. A new cycle starts.
5. **Retire** with a reason.

### Validation register

**Where:** menu **Validation**

Lists items with their status and flag (validated, due soon, overdue, revalidation required). Register a new item here.

**Step by step:**
1. Press **+ Register**, fill the form (the software-only fields appear for software) and save. The item gets a number (RGI-VP-…).

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Kind | choose: {v} | No | Special process, sterile barrier, sterilization or software. |
| Name | text | Yes | What is validated. |
| Owner | choose: {u.name} | No | The person responsible for keeping it validated. |
| Revalidate every (months) | number | No | How often the validated process must be proven again. |
| Description | long text | Yes | What it is, in a sentence or two. |
| Equipment (numbers, comma separated) | text | No | Equipment numbers used, separated by commas (for example RGI-EQ-001, RGI-EQ-002). |
| Critical parameters — one per line: name / range | long text | No | The settings that must stay within limits for the process to be valid. One per line as 'name | range', e.g. 'Seal temperature | 165-175 C'. |
| Version | text | No | Software version being validated. |
| Supplier | text | No | Who supplies the software. |
| Used for | choose: —, {v} | No | For software: quality system, production or measurement. |
| Risk class | text | No | How risky the software or item is; decides how much validation it needs. |
| Software only | tick boxes | No | Show only software items. |


### One validated item

**Where:** menu **Validation**, then open an item

Shows the details, the stages for the current cycle with their results, status and the history.

**Step by step:**
1. Record each stage and sign.
2. QA presses **Approve** and signs.
3. Record a new **version** or **trigger revalidation** with a reason.
4. **Retire** with a reason.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Stage | choose: {STAGE[s]} | No | IQ, OQ, PQ, risk assessment or software test, depending on the kind. |
| Protocol reference | text | Yes | Document number of the test plan. |
| Report reference | text | Yes | Document number of the report. |
| Date | date | Yes | The day the event happened or the record applies to. |
| Result | choose: Pass, Fail | No | Pass or fail. Only a pass counts. |
| Summary | long text | Yes | Short statement of what was done and the outcome. |
| Reason for revalidation (process, parameter or equipment change) | text | Yes | What changed that requires validation again. |
| New version | text | Yes | The new software version number. |
| Reason | text | Yes | Why you retire the item or record the change; required. |


## What the system refuses
- Approval before every required stage has passed (*stages without a passing record*).
- Recording a stage while the item is already validated: trigger revalidation first.
- A batch step that depends on a process that is not validated (see Production).
