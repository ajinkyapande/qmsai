# Nonconformance (NCR) and corrective action (CAPA)

**ISO 13485:** 8.3 (control of nonconforming product), 8.5.2 (corrective action), 8.5.3 (preventive action)

## What this module is for
A **nonconformance** is anything that does not meet a requirement: a product with a seal too narrow, a wrong label, a delivery that fails inspection. The **NCR** (Nonconformance Report) records it, decides what to do with the product, and keeps a lot from being used until that is settled. A **CAPA** (Corrective and Preventive Action) goes further: it finds the **root cause** and fixes it so it does not happen again, then checks that the fix worked.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `qev.capa.close` | Close CAPAs (QA Head) | QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.capa.raise` | Raise CAPAs | QA (NCR & CAPA) (checker); QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.capa.verify` | Approve or return CAPA plans, verify effectiveness, cancel (QA) | QA (NCR & CAPA) (checker) |
| `qev.capa.work` | Work on CAPAs: root cause, actions, submit plan, complete implementation (owner) | CAPA owner (author, reviewer) |
| `qev.nc.close` | Close NCRs (QA) | QA (NCR & CAPA) (checker) |
| `qev.nc.disposition` | Disposition NCRs of severities that name this permission | QA (NCR & CAPA) (checker); QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.nc.disposition.critical` | Disposition critical-severity NCRs (QA Head) | QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.nc.evaluate` | Evaluate NCRs, record rework re-verification, cancel NCRs (QA) | QA (NCR & CAPA) (checker) |
| `qev.nc.raise` | Raise nonconformance reports | May raise nonconformances (admin, approver, author, checker, controller, reviewer, trainer) |

## NCR statuses
`open` → `evaluated` → `dispositioned` → `closed` (or `cancelled`).

## CAPA statuses
`investigation` → `plan review` → `implementation` → `effectiveness` → `closure review` → `closed` (or `cancelled`).

## The NCR flow
1. **Raise** (anyone): describe what is wrong, the **Stage** (incoming material, in process, final, after delivery), product, lot, quantity, department, **severity** and supplier if relevant. The NCR gets a number (RGI-NCR-…). **If the lot number matches a registered lot, the lot is put on hold at once**, so it cannot be released or shipped.
2. **Evaluate** (QA, signed): is an investigation needed? If you say no, you must justify. Name an outside party to notify (for example a supplier). For product already delivered, assess whether customers must be told and whether field action is needed.
3. **Disposition** (QA, signed; critical severities need the QA Head): choose one:
   - **Use as is (concession):** needs a written justification and a confirmation that regulatory requirements are still met.
   - **Rework:** needs the number of the approved rework procedure; the result must be **re-verified**.
   - **Reject** or **Return to supplier.**
4. **CAPA:** certain severities **require** a CAPA before the NCR can close. Raise it from the NCR.
5. **Close** (QA, signed). Closing lifts the lot hold. If the disposition was reject or return-to-supplier, the lot is also **rejected**. Cancelling an NCR also lifts the hold.

## The CAPA flow
1. **Raise** from an NCR (or on its own): kind (corrective or preventive), owner, problem statement.
2. **Investigate** (owner): record the **root cause** and the method (for example 5-Why). A plan cannot be submitted without it.
3. **Plan:** add actions, each with owner and due date, then **Submit plan**. QA **approves** the plan (signed) or returns it.
4. **Implement:** owners complete each action with evidence; then the owner marks implementation complete and sets the date of the **effectiveness check**.
5. **Effectiveness:** after the delay, QA records whether the fix worked, with evidence. If not, say why.
6. **Close:** only the **QA Head** closes a CAPA (signed).

### NCR and CAPA list, raise an NCR

**Where:** menu **NCR & CAPA**

Lists NCRs and CAPAs with their status. **Raise NCR** opens the form; **Internal audits** links to the audit programme.

**Step by step:**
1. Press **+ Raise NCR**, fill the form, save.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| What is wrong | long text | Yes | What does not meet the requirement. |
| Stage | choose: {v} | No | The phase (for example IQ/OQ/PQ in validation, or a design stage). |
| Product | text | Yes | The product concerned. |
| Lot / batch | text | No | The production lot or batch number. |
| Quantity | text | No | How many units. |
| Department | text | No | The department concerned (for example QA, SCM, Production). |
| Severity | choose: {v.name} | No | How serious the nonconformance is. The scale is set by the company. |
| Supplier (if supplier-related) | text | No | The supplier involved, if the problem is supplier-related. |
| Kind | choose: Corrective, Preventive | No | The category of the record. |
| Source | choose: Complaint, Audit, Data analysis, Other | No | Where the requirement or information comes from (standard, customer brief, regulation). |
| Source reference | text | No | Document or clause the source points to. |
| Problem statement | long text | Yes | A clear description of the problem to be solved. |
| Owner | choose: {u.name} | No | The person accountable for the item. Reminders go to this person. |


### One nonconformance

**Where:** menu **NCR & CAPA**, then open an NCR

Shows the NCR, the lot and whether it is on hold, the workflow forms for the current status, linked CAPAs, and history.

**Step by step:**
1. QA: **Evaluate** and sign.
2. QA: **Disposition** and sign. For rework fill the procedure; for a concession fill the justification and regulatory confirmation.
3. If the rework was chosen, record the **re-verification** result.
4. Raise the **CAPA** if required.
5. Press **Close** and sign.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Investigation needed? | choose: Yes, No | No | Whether the nonconformance needs a root-cause investigation. If 'No', you must justify. |
| Note (justify if no investigation) | text | No | Remark. If you decide not to investigate, say why. |
| External party to notify (e.g. supplier), if any | text | No | Which outside company must be informed, if any. |
| Customer notification assessment | text | Yes | Your decision on whether customers must be told, and why. |
| Field action assessment | text | Yes | Your decision on whether action in the field (recall, advisory) is needed. |
| Decision | choose: {v} | No | What to do with the product: use as is, rework, reject or return to supplier. |
| Justification (required for a concession) | text | No | Why it is acceptable to use the product despite the nonconformance. |
| Concession: regulatory requirements are met? | choose: No / not applicable, Yes, confirmed | No | Confirm that using a nonconforming product 'as is' still meets all regulatory requirements. Required for a concession. |
| Rework: approved procedure (document number) | text | No | The approved SOP to follow when reworking nonconforming product. |
| Result | text | Yes | The re-verification result of the reworked product (for example a test value). |
| Passed? | choose: Passed, Failed | No | Whether the check passed. |
| Kind | choose: Corrective, Preventive | No | Corrective (fix an existing problem) or preventive (stop a possible one). |
| Owner | choose: {u.name} | No | The person responsible for the CAPA. |
| Department | text | No | The department concerned (for example QA, SCM, Production). |
| Problem statement | long text | Yes | A clear description of the problem to be solved. |
| Reason | text | Yes | Why you cancel; required. |


### One CAPA

**Where:** open a CAPA from its NCR or from the list

Shows the problem, root cause, action plan, effectiveness check and history, with the form for the current status.

**Step by step:**
1. Owner: record the **root cause**, add actions, **Submit plan**.
2. QA: **Approve plan** (signed).
3. Owner: complete actions with evidence, then **Complete implementation**.
4. QA: record effectiveness (signed).
5. QA Head: **Close** (signed).

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Method | choose: {v} | No | The root-cause technique used. |
| Root cause | long text | Yes | The underlying reason the problem happened, not just the symptom. |
| Action | text | Yes | One step of the plan. |
| Owner | choose: {u.name} | No | Who must do the action. |
| Due date | date | Yes | The date by which it must be done. |
| Reason | text | Yes | Why you return or cancel; required. |
| Date of the effectiveness check | date | Yes | When you will check that the corrective action really worked. |
| Evidence of effectiveness | long text | Yes | Proof the corrective action worked (test results, fewer complaints, audit result). |
| Why not effective | text | Yes | If the action did not work, why not. |


## What the system refuses
- Rework without an approved procedure; a concession without justification and confirmation.
- Closing an NCR that needs a CAPA before one exists (*needs a CAPA*), or before rework is re-verified.
- Submitting a CAPA plan without a root cause (*root-cause analysis first*).
- Closing a CAPA by anyone other than the QA Head.
- Signing with a wrong password.
