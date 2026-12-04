# Change control

**ISO 13485:** 4.1.4 and 5.4.2 (planning and control of changes to the QMS)

## What this module is for
Any planned change (a new process setting, equipment, a major SOP change, a new facility, an organisation change) must be **described, assessed by every affected function, approved, carried out, and its result checked** before it is closed. This module is that record: one **change request** from idea to closure.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `mgt.change.approve` | Approve, reject and close changes (QA Head) | QA Head (change disposition) (approver) |
| `mgt.change.assess` | Assess the impact of changes for a function | Production impact assessor (reviewer); QA impact assessor (checker) |
| `mgt.change.raise` | Raise change requests | Change initiator (author) |

## Statuses
`draft` → `assessment` → `implementation` → `closed` (or `rejected`, or `cancelled`).

## The flow
1. **Raise** (initiator): choose the **Type**, describe the change, reason, impacted processes and ISO clauses, **risk assessment**, target date and resources.
2. **Submit** (initiator signs *Change requested*). It moves to **assessment**.
3. **Impact assessment:** each function required by the change type (for example QA and Production) records its assessment: impact on the QMS, impact on the device and its regulatory status, and whether an authority must be told. Each assessment is **signed**. One per function.
4. **QA Head decides:** approve or reject. Approval is **refused until every required function has assessed** (hard stop).
5. **Checklist:** on approval, the system builds an **action checklist** from the type's template (documents to revise, training to give, validation to do). More actions can be added. Each action has an owner and a due date.
6. **Carry out:** owners complete each action with **evidence**. An action that names a document completes by itself when that document's revision becomes effective.
7. **Close** (QA Head signs) with **closure evidence**. Closing is **refused while any action is open** (hard stop). A closed change cannot be edited.

### Change register and raise form

**Where:** menu **Changes**

Lists all changes with status and target date, and the form to raise a new one.

**Step by step:**
1. Fill the form completely and save. The change gets a number such as RGI-CC-0001.
2. Open the change to continue.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Type | choose: Choose…, {t.name} | Yes | The category. |
| Title | text | Yes | A short name for the record. |
| Description of the change | long text | Yes | What exactly is being changed. |
| Reason / justification | long text | Yes | Why the decision was made. |
| Impacted processes and ISO clauses — one per line | long text | No | Processes and ISO clauses touched by the change, one per line. |
| Risk assessment | long text | Yes | Your assessment of the risk of the change (what could go wrong, how bad, how likely). |
| Target implementation date | date | Yes | Date by which the change should be in place. |
| Resources needed | text | No | What is required to carry out the change. |


### One change request

**Where:** menu **Changes**, then open a change

Shows the change, the workflow buttons, each function’s assessment, the action checklist and the history.

**Step by step:**
1. Initiator: **Submit** with your password.
2. Assessor: choose your function, enter your assessment and sign.
3. QA Head: **Approve** or **Reject** with a signature.
4. Action owner: complete each action with evidence.
5. QA Head: **Close** with closure evidence.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Reason | text | Yes | Why you reject or cancel; required. |
| Impact on the QMS (processes, documents, training) | long text | Yes | Which processes, documents and training must change because of this change. |
| Impact on the device and its regulatory status | long text | Yes | Whether the change affects the device's safety, performance or registration. |
| Must a regulatory authority or notified body be notified? | choose: No, Yes | No | Does the law require you to tell a regulator or notified body about this? |
| Comments | text | No | Free-text remarks. |
| Kind | choose: {v} | No | Type of action to add: revise a document, train, validate, or other. |
| Title | text | Yes | What the action is. |
| Document number (optional, e.g. RGI-SOP-QA-003) | text | No | The company's number for the document. Leave empty to get the next number automatically. |
| Owner | choose: {u.name} | No | The person who must do the action. |
| Due date | date | Yes | The date by which it must be done. |
| Closure evidence (effectiveness, records) | long text | Yes | Proof that the change worked and is complete. Required before closing a change. |


## What the system refuses
- Approving before every required function has assessed (*gate failed: mgt.change.disposition*).
- Closing while actions are open (*gate failed: mgt.change.closure*).
- An assessment signed with a wrong password.
