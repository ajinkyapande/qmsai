# Suppliers and purchasing control

**ISO 13485:** 4.1.5 (outsourced processes), 7.4 (purchasing)

## What this module is for
Anything you buy or outsource can affect product quality, so suppliers must be **evaluated, approved, monitored and sometimes dropped**. Outsourced services (ethylene-oxide sterilization, test laboratories, calibration, pest control) need a **written quality agreement**. This module keeps the **quality view** of each supplier.

> **SAP stays the system of record** for vendor master data, orders and receipts. This module only links to it through the supplier's **SAP code**. It does not duplicate SAP, and no SAP connection is built yet.

## Key ideas
- **Class (A, B, C):** the supplier's risk class. It decides how strict the controls are (inspection level, evaluation frequency, whether an agreement is needed).
- **Scope:** what the supplier is approved to supply (for example *EtO sterilization*). A supplier can be approved for some scopes and not others.
- **Quality agreement:** a signed contract on quality duties. It has a review date (yearly).
- **Evaluation:** a yearly weighted score from several criteria (quality, timeliness, financial terms, certifications, goodwill).
- **Approved Vendor List (AVL):** the list on the Suppliers page: each supplier with its status, scopes, agreement review date and latest score.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `sup.admin` | Configure supplier classes, scopes and evaluation criteria | Supplier quality administrator (controller) |
| `sup.evaluate` | Record signed supplier evaluations | Supplier evaluator (checker) |
| `sup.supplier.approve` | Approve, condition, suspend, release, disqualify suppliers; sign agreements (QA) | QA supplier approval (approver) |
| `sup.supplier.manage` | Register suppliers and draft quality agreements (Purchase/SCM) | Purchase / SCM (suppliers) (author) |

## Statuses of a supplier
`pending` → `approved` ↔ `conditional` → `suspended` → `disqualified` or `discontinued` (final).
- **Conditional:** approved with limits, reason required.
- **Suspended:** purchases stop until released, reason required.
- **Disqualified / discontinued:** final, reason required.

## The flow
1. **Register** (Purchase/SCM): name, **SAP Business Partner code**, contact, **class** and **why this class**.
2. **Request approval** for a scope.
3. **Draft the quality agreement** for that scope (title, signed-document reference).
4. **Agreement effective** (QA, signed): with an effective date. The review date is set one year later.
5. **Approve the supplier** (QA, signed). **Refused unless the supplier has a class and, where the class requires an agreement, an effective agreement covers the scope.**
6. **Evaluate** (evaluator, signed): enter a score for each criterion for the period (for example FY 2026-27) and an outcome. The weighted total is shown on the vendor list.
7. **Monitor:** suspend, condition, release or disqualify with a reason when needed.

### Suppliers (vendor list) and register form

**Where:** menu **Suppliers**

The Approved Vendor List with each supplier’s status, agreement and evaluation, and the form to register a new supplier.

**Step by step:**
1. Press **+ Register supplier** (Purchase/SCM), fill the form and save.
2. Click a supplier to open it.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | The name of the item. |
| SAP Business Partner code | text | No | The supplier's code in SAP, to link the quality record to the SAP vendor. |
| Contact | text | No | Who to reach (name, e-mail or phone). |
| Class | choose: — later —, {k.code} · {k.name} | No | The risk class (A, B or C) of the supplier. It decides how strict the controls are. |
| Why this class | text | No | The reason for the risk class given to the supplier. |


### One supplier

**Where:** menu **Suppliers**, then open a supplier

Shows status, class, scopes, approvals, agreements, evaluations and history.

**Step by step:**
1. Request approval for a scope.
2. Draft an agreement for that scope; QA makes it effective with a signature.
3. QA approves the supplier with a signature.
4. The evaluator signs a yearly evaluation.
5. QA can suspend, condition, release, disqualify or discontinue, each with a reason and signature.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Reason | text | Yes | Why you take the action (conditional, suspend, disqualify, terminate); required. |
| Request approval for | choose: {sc.name}{sc.outsourced ? " (outsourced)" : ""} | No | What you are asking top management to approve. |
| Effective from | date | Yes | The day the rule starts to apply. |
| Review outcome | text | Yes | Result of the review: no change needed or a revision needed. |
| Reason to terminate | text | Yes | Why the supplier relationship or agreement ends. |
| Title | text | Yes | The agreement’s title. |
| Reference (signed document no.) | text | Yes | Number of the signed document that evidences the item. |
| Period (e.g. FY 2026-27) | text | Yes | The time span the objective or review covers. |
| Score per criterion (0 to 100) | number | Yes | One score for each evaluation criterion; the criterion's weight (company setting) is shown beside it. The weighted total is the supplier score. |
| Outcome (no thresholds configured) | choose: Acceptable, Conditional, Unacceptable | No | The result in your own words, because no numeric thresholds are set yet. |
| Comments | text | No | Free-text remarks. |
| Name | text | Yes | The supplier’s name. |
| SAP code | text | No | The item or vendor code in SAP. |
| Contact | text | No | Who to contact at the supplier. |
| Class | choose: —, {k.code} · {k.name} | No | The risk class (A, B or C) of the supplier. It decides how strict the controls are. |
| Why this class | text | No | The reason for the risk class given to the supplier. |
| Covers | tick boxes | No | The scope(s) this agreement covers (for example EtO sterilization). |


## What the system refuses
- Approval without a class, or without an effective agreement where the class requires one (*no effective quality agreement covers this scope*).
- Signing an evaluation or approval with a wrong password.
- Any status change that needs a reason without one.

## Not built yet
Incoming inspection, supplier corrective action requests and purchase-order checks wait for the decision on how SAP is connected.
