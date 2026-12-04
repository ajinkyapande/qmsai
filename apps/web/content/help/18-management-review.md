# Management review

**ISO 13485:** 5.6 (management review)

## What this module is for
At planned intervals top management must **review the whole quality system**: is it suitable, adequate and effective? The standard names **twelve inputs** (a to l) that must be reviewed and **four outputs** (a to d) that must be decided. This module **gathers the inputs from every other module**, records the decisions with owners and dates, has the chair approve the minutes with a signature, and follows the actions until they are done.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `mgt.review.approve` | Chair management reviews and approve the minutes (top management) | Management review chair (top management) (approver) |
| `mgt.review.prepare` | Plan management reviews, compile the pack, record outputs and actions (Management Representative) | Management review preparer (MR) (controller) |

## Statuses
`planned` → `held` → `closed` (or `cancelled`).

## The twelve inputs (compiled automatically)
The system gathers each input for the review period from the other modules where it can; where there is nothing to gather, add a note.

| | Input |
|---|---|
| a | Feedback |
| b | Complaint handling |
| c | Reporting to regulatory authorities |
| d | Audits |
| e | Monitoring and measurement of processes |
| f | Monitoring and measurement of product |
| g | Corrective action |
| h | Preventive action |
| i | Follow-up actions from previous management reviews |
| j | Changes that could affect the QMS |
| k | Recommendations for improvement |
| l | Applicable new or revised regulatory requirements |

## The four outputs (decisions)

| | Output |
|---|---|
| a | Improvement needed to maintain the suitability, adequacy and effectiveness of the QMS and its processes |
| b | Improvement of product related to customer requirements |
| c | Changes needed to respond to applicable new or revised regulatory requirements |
| d | Resource needs |
Each decision has an **action**, an **owner** and a **due date**.

## The flow
1. **Plan** (Management Representative): title, meeting date, period covered, chair (top management), attendees.
2. **Compile from all modules:** one button fills the inputs for the period. For an input with no data, add a **note** explaining why (for example "nothing to report").
3. **Decisions:** record each decision under an output, with actions, owners and dates.
4. **Approve the minutes** (chair, signed): **refused until every input has data or a note.** The pack and the minutes are then frozen.
5. **Close** (MR) when every action is done. The next review shows how these actions ended.

### Management reviews

**Where:** menu **Management review**

Lists reviews with status and shows the plan form to the Management Representative.

**Step by step:**
1. Press **+ Plan review**, fill the form and save. The review gets a number (RGI-MRM-…).

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Title | text | Yes | A name for the review, for example "Annual management review 2026". |
| Meeting date | date | Yes | When the meeting takes place. |
| Period from | date | Yes | First day covered by the inputs. |
| Period to | date | Yes | Last day covered by the inputs. |
| Chair (top management) | choose: {u.name} | No | The senior person who leads the review and signs the minutes. |
| Attendees | tick boxes | No | Who attends. |


### One management review

**Where:** menu **Management review**, then open a review

Shows the twelve inputs with their data or notes, the decisions under each output, the actions, and the forms for the current status.

**Step by step:**
1. MR: press **Compile from all modules**.
2. MR: add a note to each input that has no data.
3. MR: record each decision and its actions.
4. Chair: type the **Minutes** and sign to approve them.
5. MR: **Close** the review when the actions are done.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Action | text | Yes | What must be done as a result. |
| Owner | choose: {u.name} | No | Who must do it. |
| Due | date | Yes | By when. |
| Output | choose: {k}) {v} | No | Which of the four required outputs the decision belongs to (a to d). |
| Decision | text | Yes | What was decided. |
| Minutes | long text | Yes | The written minutes of the meeting. Frozen once the chair approves. |
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically with the meaning “Management review minutes approved”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Reason | text | Yes | Why you cancel; required. |


## What the system refuses
- Approving minutes while an input has neither data nor a note (*inputs without data or a note*).
- Changing a review after the minutes are approved.
