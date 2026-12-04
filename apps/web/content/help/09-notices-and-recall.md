# Advisory notices and recalls

**ISO 13485:** 8.3.3 (advisory notices), 7.2.3 (communication with customers)

## What this module is for
When a problem affects product already in customers' hands, the company must **tell them**: an **advisory notice** (a warning), a **field safety notice**, a **recall** (take it back), or a **mock recall** (a practice). This module holds the notice, the **distribution list** of customers, who has **acknowledged**, and which **authorities** were told.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `cus.notice.approve` | Approve, issue and close advisory notices / recalls (Q-022) | Advisory notice approver (approver) |
| `cus.notice.raise` | Raise advisory notices / recalls and track recipients and authorities | Advisory notice coordinator (checker) |

## Statuses
`draft` → `approved` → `issued` → `closed` (or `cancelled`).

## The flow
1. **Raise** (coordinator): type, products, **lots**, reason, what customers must do, and optionally the related complaint.
2. **Distribution list:** add each customer with contact and quantity supplied. For a notice that names lots, press **Fill from traceability**: the system adds every customer who received those lots, from the dispatch records in Production, with the quantity. Customers already on the list are skipped. Then complete the contact details.
3. **Approve** (approver, signed) and **Issue** (signed). The issue date is recorded.
4. **Follow up:** for each customer record the **acknowledgement** date, or why none can be obtained. Record each **authority** notified, with date and reference.
5. **Close** (signed) with an **effectiveness summary**. **Refused until every recipient is answered.**

### Notices list and raise form

**Where:** menu **Notices & recall**

Lists notices with status and shows the form to raise one.

**Step by step:**
1. Press **+ Raise notice**, fill the form, save.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Type | choose: {v} | No | Advisory notice, recall, field safety notice or mock recall. |
| Products | text | Yes | The products concerned. |
| Lots (comma separated) | text | No | Lot numbers concerned, separated by commas. |
| Related complaint | text | No | Complaint linked to this record. |
| Reason | long text | Yes | Why the notice is needed (for example "seal failure on lot …"). |
| Action required of customers | long text | Yes | What customers must do on receiving the notice (stop using the product, return it, check stock, and so on). |


### One notice or recall

**Where:** menu **Notices & recall**, then open a notice

Shows the notice, the distribution list with acknowledgements, authorities, and the forms for the current status.

**Step by step:**
1. While in draft: add recipients, or press **Fill from traceability**.
2. Approve, then issue (signatures).
3. Record each acknowledgement and each authority notified.
4. Close with the effectiveness summary.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Customer | text | Yes | The customer's name. |
| Contact | text | Yes | Who to reach (name, e-mail or phone). |
| Quantity supplied | text | No | How many units the customer received. |
| Authority / representative | text | Yes | The regulator (for example CDSCO) or the representative you reported to. |
| Notified on | date | Yes | Date the authority or party was told. |
| Reference | text | Yes | The authority’s reference or the document number of your notification. |
| Issued on | date | Yes | Date the notice was sent out. |
| Effectiveness summary | long text | Yes | Short statement showing the action worked, written when closing. |
| Reason | text | Yes | Why you cancel or remove a recipient; required. |


## What the system refuses
- Closing before every recipient has acknowledged or has a reason recorded.
- Approving or issuing without the permission or with a wrong password.
