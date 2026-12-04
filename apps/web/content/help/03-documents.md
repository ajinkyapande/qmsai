# Documents (SOPs, forms, manuals and external documents)

**ISO 13485:** 4.2.3 (medical device file), 4.2.4 (control of documents), 4.2.5 (control of records)

## What this module is for
A company's procedures must be **written, approved, current, available where needed, and withdrawn when obsolete**. This module holds them. An **SOP** (Standard Operating Procedure) says how a task is done. A **form** is a template a person fills in when doing it (for example a training assessment record). The **Quality Manual** describes the whole system. Documents are stored as *structured sections*, not loose Word files, and the system produces the familiar SOP layout and a PDF.

## Key ideas
- **Document** = the thing with a number (for example RGI-SOP-QA-001). **Revision** = one version of it (Rev 00, Rev 01 …). Only one revision is *effective* at a time.
- **Three people, three signatures:** *Prepared* (author), *Checked* (checker), *Approved for issue* (approver).
- **Effective date:** the day a revision starts to apply. Older revisions become *superseded* but stay readable.
- **Periodic review:** every 2 years a document must be re-read. A "no change" review is recorded without creating a new document.
- **Training link:** when a revision becomes effective, training is assigned automatically (see Training).

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `doc.admin` | Administer document types, templates and settings | Document controller (controller) |
| `doc.document.create` | Create documents | Author (author) |
| `doc.revision.approve` | Approve and withdraw revisions | Approver (approver) |
| `doc.revision.author` | Prepare and edit draft revisions | Author (author) |
| `doc.revision.check` | Check (review) revisions | Checker (checker) |
| `doc.revision.review` | Complete periodic reviews of effective revisions | Periodic reviewer (reviewer) |
| `doc.revision.view_superseded` | See superseded (older) revisions of documents | Approver (approver); Document controller (controller) |

## Statuses of a revision
`draft` → `in review` → `pending approval` → `approved` (effective) → `withdrawn` (final).
- **Draft:** the author is writing.
- **In review:** waiting for the checker. The checker can **return** it to draft with a reason.
- **Pending approval:** checked, waiting for the approver. The approver can **reject** it back to draft with a reason.
- **Approved / effective:** in force from its effective date.
- **Withdrawn:** taken out of use with a reason. Final.

### Documents list and new document

**Where:** menu **Documents**

Lists the currently effective documents and lets a person with the right permission start a new one. Search finds effective documents by words in their title or number.

**Step by step:**
1. Type words in **Search effective documents** to filter the list.
2. To create one, choose the **Type** and **Department**, type a **Title**, then press the create button. For a form, also choose its **Parent document** (the SOP it belongs to).
3. The system gives the document its number automatically (for example RGI-SOP-QA-006) from the company numbering pattern.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Search effective documents | text | No | Type words to find currently valid documents. |
| Type | choose: {t.code} — {t.name} | No | The kind of document (SOP, form, manual…). Each type has its own numbering pattern and rules. |
| Department (SOPs) | text | No | Department code used in SOP numbers (RGI-SOP-<DEPT>-NNN). |
| Parent document (forms only) | choose: —, {d.docNumber} {d.title} | No | The SOP that a form belongs to. |
| Title | text | Yes | The title shown in lists and on the SOP header. |


### One document (draft, review, approval, history)

**Where:** menu **Documents**, then open a document

The workspace for one revision. It shows the header (number, revision, effective date, review-due date), each section of the SOP, the signature panel, the status and the action forms that apply to the current status.

**Step by step:**
1. **Author:** fill each section. For sections that do not apply, tick **not applicable**. Press **Save** on each section.
2. Press **Submit** and type your password to sign *Prepared*. An incomplete document is refused.
3. **Checker:** open the document, read it, then **Check** (signs *Checked*) or **Return** with a reason.
4. **Approver:** choose the **Effective date** and **Approve** (signs *Approved for issue*), or **Reject** with a reason.
5. The approved revision gets a PDF in the SOP layout (link on the page). The signature panel lists every signature with name, meaning and time.
6. **Reviewer:** on an effective document, record the periodic **review**: *no change* (recorded, no new document) or *revision needed* (opens a new draft).
7. **Withdraw** takes an effective document out of use (reason required).
8. Other links on the page: **History** (the tamper-evident audit trail, with CSV export) and **Compare** (what changed between two revisions).

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Effective date | date | No | The day the document or rule starts to apply. |
| Reason | text | No | Why you are returning, rejecting, withdrawing or changing. Required; kept in the history. |
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Outcome | choose: No change required, Revision required | Yes | Result of the periodic review: no change needed, or a revision is needed. |
| Comment (required if a revision is needed) | text | No | Your remark. You must write one if you say the document needs a revision. |
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically with the meaning “Reviewed”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Change type | choose: Substantive change, Periodic review, no change | No | Kind of change when a new revision is started (for example administrative or content). |
| Reason (required) | text | No | Why. You cannot continue without writing it. |
| New owner | choose: {u.name} | No | The person who becomes responsible for the document. |
| SOP in Word (.docx) | text | Yes | The SOP file in Word format. The system reads its sections into structured fields. |


### External documents

**Where:** menu **Documents**, link **External documents**

Standards, regulations and customer documents that you use but do not write (for example ISO 13485, a customer specification). Each has an identifier, edition, owner and a check interval, so you notice when a new edition is published.

**Step by step:**
1. Add the document with its **Identifier**, **Edition**, **Title**, **Source** (where you obtained it), **Owner** and how often to check.
2. When you check for a newer edition, record **Checked on** and the **Outcome**. If there is a new edition, enter **New edition**.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Checked on | date | No | Date the check was done. |
| Outcome | choose: Still the current edition, Newer edition found | No | The result or conclusion. |
| New edition | text | No | The new published edition of an external document. |
| Note | text | No | Free-text remark. |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Identifier | text | Yes | The name or code that identifies the item. |
| Edition | text | Yes | Version of an external document (standard, regulation) as published. |
| Source | text | Yes | Where the requirement or information comes from (standard, customer brief, regulation). |
| Title | text | Yes | A short name for the record. |
| Owner | choose: {u.name} | No | The person accountable for the item. Reminders go to this person. |
| Check every (months) | number | No | How often an interim check of the instrument is due (between calibrations). |
| Last checked | date | No | Date the item was last checked. |
| Used by (distribution) | text | No | Who uses this external document. |


## What the system refuses
- Submitting a draft whose required sections are empty.
- Checking or approving without the permission (including your own document): *missing permission doc.revision.check*.
- Returning or rejecting without a **Reason**.
- Signing with a wrong password.
- Changing an approved revision. Corrections are a new revision with a reason.

## Good to know
- The audit trail page shows each event with the person, time and reason, and is protected against editing (each line includes a fingerprint of the previous one).
- Retention (how many years a record is kept) is set per document type in **Retention**. See Administration.
- Existing Word SOPs can be imported by the document controller. See Administration.
