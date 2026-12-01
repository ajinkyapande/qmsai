<div class="cover">

# QMS — User Guide

**Document control and training: from a new SOP to approval, training, issue and periodic review**

ISO 13485:2016 §4.2.4 and §6.2 · paperless approval and training with electronic signatures

<div class="meta">

Prototype release — demo data only, not validated, not for regulated use.<br>
Build: {{BUILD}}

</div>
</div>

## 1. About this guide

This guide walks through every step of the document-control workflow as it appears on screen. All screenshots come
from the real application, captured automatically by `pnpm --filter @qms/web guide:screens`. The PDF is rebuilt from
this text on every commit that changes the app or the guide, so it always matches the code in the same commit.

### Who does what

| Role (demo user) | Can do | Signs as |
|---|---|---|
| Author (Asha Author) | Create documents, write drafts, **Submit** | "Prepared" |
| Checker (Chetan Checker) | **Check**, or **Return** to the author with a reason | "Checked — reviewed for adequacy" |
| Approver (Aarti Approver) | **Approve** with an effective date, **Reject**, **Withdraw** | "Approved for issue" |
| Trainer (Tara Trainer) | Write assessment questions, **Verify** training | "Training verified" |
| Every user (trainee) | Take the training assessment, or confirm "read and understood" | "Trained — assessment submitted" / "Read and understood" |
| Periodic reviewer (Ravi Reviewer) | **Record review** of an effective document | "Reviewed — no change required" / "Reviewed — revision required" |
| Document controller (Dev Controller) | Set up document types, templates, numbering and review rules | — |
| Administrator (Adi Admin) | Invite employees by e-mail, assign roles, disable users who leave | — |

**Separation of duties** is enforced by the system: the checker cannot be the author, and the approver can be neither
the author nor the checker of the same revision.

**Electronic signatures.** Every approval step asks for your password again. That re-entry is your signature. It is
stored with your name, the date and time, the meaning shown above, and a fingerprint (hash) of the exact document
content you signed. Each person's password is personal. Never share it.

### The life of a revision

Draft → In review → Pending approval → Approved → **Effective** → Superseded (when the next revision becomes effective)

A withdrawn effective revision becomes **Obsolete**. Effective, superseded and obsolete revisions can never be edited.
A change always means a new revision with a reason.

## 2. Signing in

Open the address you were given and sign in with your e-mail and password. There is no self-registration: the
administrator invites you by e-mail (chapter 11). The invitation link opens a page where you choose your password: at
least 12 characters. That password is also your electronic signature, so keep it to yourself. If you forget it, use
**Forgot your password?** on the sign-in page; a link valid for one hour is e-mailed to you. After 12 hours you are
asked to sign in again.

![Choose your password](screenshots/28-set-password.png)

![Sign-in page](screenshots/01-sign-in.png)

## 3. Notifications: the bell and e-mails

The bell at the top right of every page shows how many notifications you have not read yet.

![Notification bell](screenshots/24-bell.png)

You are notified in the app **and by e-mail** when something needs you or concerns your work:

| When | Who is notified |
|---|---|
| An author submits a revision | Everyone who may check it (not the author): "Approval request: please check …" |
| A checker checks it | Everyone who may approve it (not the author or checker): "Approval request: please approve …" |
| An approver approves it | The author and the checker: "Approved: …, effective …" |
| A revision is returned, rejected or withdrawn | The author |
| Training is assigned / verified | The trainee |
| Training is passed and waits for verification | The trainers (not the trainee) |
| A reminder or an overdue warning is due | The person responsible |

E-mails contain only the subject and a link into the QMS, never the content of the document. Click the bell to see
**Needs your attention** (your open tasks) and all notifications, newest first. Opening a notification marks it read;
**Mark all read** clears the badge.

![Notifications page](screenshots/25-notifications.png)

## 4. The dashboard

**My tasks** lists everything waiting for *you*, oldest first: drafts to submit, revisions to check or approve, and
documents due for periodic review within 30 days. The **Training** card lists training to take or to verify. The tiles show document counts, and **Notifications** lists
reminders and escalations from the daily check.

![Dashboard](screenshots/02-dashboard.png)

## 5. Creating a document (Author)

### Step 1 — Open Documents

**Documents** shows the master list: number, title, current revision, status, effective date and review-due date.

![Documents master list](screenshots/03-documents.png)

### Step 2 — New document

Choose the **type** (for example SOP), the **department** (for example QA) and a **title**, then click **Create draft**.
The number is assigned automatically and never reused, for example `RGI-SOP-QA-001`. Revision 00 opens as a draft.

![New document form](screenshots/04-new-document.png)

### Step 3 — The draft

The draft follows the company SOP template: Purpose, Scope, Definition, Health & Safety, Responsibility, Material,
Procedure, Calibrations, Process map, Reference, Cross reference, Annexures and Abbreviations. The bar at the top shows
where the revision is in the approval flow.

![New draft](screenshots/05-new-draft.png)

### Step 4 — Write each section

Type the text and click **Save** under each section. Rules:

- **Procedure:** one step per line, starting with its number (`7.1.1 …`).
- **Lists** (for example Annexures): one item per line.
- Tick **Not applicable** where the template allows it.

If someone else saved the same draft since you opened it, your save is refused and nothing is overwritten. Reload the
page and redo your change.

![Saving a section](screenshots/06-section-saved.png)

### Step 5 — Submit ("Prepared")

When every required section is filled or marked not applicable, enter your password under **Submit** and click it.
If something is missing, the message lists the missing sections. A wrong password is refused, and so is a reason
left empty where one is required.

![Submit with e-signature](screenshots/07-submit.png)

After submitting, the revision is **In review** and the draft is locked.

![Revision in review](screenshots/08-in-review.png)

## 6. Checking (Checker)

The revision appears in the checker's **My tasks**.

![Checker's tasks](screenshots/09-checker-tasks.png)

Open it, read the content, and either:

- **Check:** enter your password to sign "Checked — reviewed for adequacy". The revision moves to *Pending approval*.
- **Return:** give a reason and sign. The revision goes back to the author as a draft.

![Check with e-signature](screenshots/10-check.png)

## 7. Approving (Approver)

Open the revision from **My tasks**, choose the **effective date** (today or later) and sign "Approved for issue".
**Reject** sends it back to the author with a reason.

![Approve with effective date](screenshots/11-approve.png)

- **Effective date today:** the revision becomes **Effective** at once, and the previous revision (if any) becomes
  **Superseded**.
- **Effective date in the future:** the revision is *Approved* and becomes effective automatically on that date
  (daily check).

The review-due date is calculated from the effective date (every 2 years by default, per document type).

![Effective document](screenshots/12-effective.png)

The document page shows all three e-signatures with names and times (below) and the generated revision history.

![Signatures and history](screenshots/13-signatures.png)

## 8. Training on a new revision (Trainer and trainees)

When a revision that requires training is **approved**, everyone the company's training matrix names gets a training
task with a due date (14 days in the demo), plus reminders. In this demo, everyone is trained on every SOP. In real use
the matrix is set per document type and department. The demo rules are open questions for the Head of Quality: pass
mark 80%, 3 attempts, and the revision may become effective before training is complete. A company can switch on
"effective only after training" (Quality Manual p47). The approved revision then waits until everyone is trained.

### Step 1 — The trainer writes the assessment

On the document page, the **Training** card lists who must be trained and how far they are. Trainers also see the
question box. Write one question per line:

- `TF | statement | true or false | marks`: a true/false question with its answer.
- `FILL | sentence with ____ | answer; other accepted answer | marks`: fill in the blank.

Questions without an answer and repeated questions are refused. The answers are never shown to trainees. Once
someone has attempted the assessment, the questions are locked. For a new revision, **Copy questions from the
previous revision** reuses the last bank. A revision without questions is trained with a signed "Read and
understood" instead.

![Question bank](screenshots/18-question-bank.png)

### Step 2 — The trainee takes the assessment

**Training** in the menu (and the dashboard) lists your open training, earliest due first. Read the document first,
then click **Start**.

![My training](screenshots/19-my-training.png)

Answer every question and sign with your password. Marking is automatic. True/false must match. Fill-in answers
ignore capitals and extra spaces. Every attempt is kept permanently, with the revision, attempt number, score, pass
mark and result.

![Assessment](screenshots/20-assessment.png)

If you do not pass, read the SOP again and retry while attempts are left. When you pass, the trainer verifies it
next.

![Attempt result](screenshots/21-attempt-result.png)

### Step 3 — The trainer verifies

Trainers see passed training under **Waiting for my verification**. Signing "Training verified" completes the
training. Nobody can verify their own training: another trainer must sign.

![Verify training](screenshots/22-verify.png)

The document's **Training** card is the training record: trainee, status, attempts, best score and who verified it.

![Training record](screenshots/23-training-record.png)

When a newer revision replaces this one, open training on the old revision is cancelled, and new training is
assigned for the new revision. Completed training records are kept.

### The approved PDF

**⇩ PDF** at the top of a document opens it in the company layout:
- the header with document number, revision, effective date, revision-due date and page numbers;
- the sections in template order, with "Not applicable" printed;
- the revision history;
- the Prepared / Checked / Approved table with names, meanings and times;
- the footer with the form number (e.g. RGI-SOP-QA-001-F01-00) and the confidentiality note.

The approved PDF is created **once**, when the revision is approved. It is stored with a fingerprint (SHA-256, shown
on the document page). Every copy is checked against that fingerprint before it is shown, so a changed file is never
handed out.

Every copy you open is stamped "UNCONTROLLED WHEN PRINTED" with the time and your name. Old copies show a large
**SUPERSEDED** or **OBSOLETE** watermark. Drafts show "DRAFT — NOT APPROVED".

![Approved PDF, first page](screenshots/29-pdf.png)

## 9. Periodic review (Reviewer)

Every effective document must be reviewed before its **review-due date**. The owner gets reminders before the due date
(30, 15 and 0 days in the demo). If the review is overdue, it escalates to the document controller after 7 days.
Reviews due within 30 days appear in the reviewer's **My tasks**.

Open the document and use **Periodic review**:

- **No change required:** sign "Reviewed — no change required". What happens next is a company setting:
  - *New revision* (this demo, current company practice): a new draft opens with the reason **"No change, periodic
    revision"**. It goes through check and approval like any revision.
  - *Renew due date*: the same revision stays effective, and its review-due date is renewed from today.
- **Revision required:** say what must change (required). A new draft opens with your comment as the reason.

![Periodic review](screenshots/14-periodic-review.png)

The new draft opened by the review then follows chapters 5–8.

![Draft opened by the periodic review](screenshots/15-periodic-draft.png)

## 10. Other actions

- **Start revision** (on an effective document with no open draft): substantive change or periodic revision without
  change. A reason is required.
- **Withdraw** (approver): withdraws a revision. An effective revision becomes *Obsolete*, and the document is marked
  withdrawn. A reason and signature are required.
- **Actions you are not allowed to do** may be shown with the permission they need. The system refuses them when you
  try, and nothing changes.

## 11. Administration: inviting users (Administrator)

Only administrators see **Administration → Users**. To add an employee, enter their name and e-mail, tick their
roles (for example Checker), and click **Send invitation**.

![Invite a user](screenshots/26-invite.png)

The employee receives an e-mail "You are invited to the QMS" with a **Set my password** button. The link works once,
for 72 hours. **Send invitation again** sends a fresh link.

The users list shows everyone with their roles and status. Under **Manage** you can:
- change roles: give a reason, which is kept in the audit trail;
- **Disable user** for someone who left: they can no longer sign in, and their records stay.

Administrators cannot remove their own administrator role or disable themselves, so the company is never locked out.

![Users](screenshots/27-users.png)

## 12. Appearance: dark mode and phones

The app follows your device's light or dark setting. The theme button at the bottom of the menu switches between
**Auto**, **Light** and **Dark**.

![Dark mode](screenshots/16-dark-mode.png)

On a phone, the menu moves to the top and tables become cards.

![Phone view (mobile)](screenshots/17-mobile.png)

## 13. Questions and limits of this prototype

- Demo data only. Multi-factor sign-in is not built yet.
- Training-matrix and training-rule settings have no screens yet; they are set up by the administrator.
- Report problems with a screenshot and the time they happened. Every action is in the audit trail.
