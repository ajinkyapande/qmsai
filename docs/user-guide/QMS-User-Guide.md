<div class="cover">

# QMS — User Guide

**Document control, training, change control, quality events, suppliers, complaints and management review**

ISO 13485:2016 §4–§8 · paperless quality management with electronic signatures

<div class="meta">

Prototype release — demo data only, not validated, not for regulated use.<br>
Build: {{BUILD}}

</div>
</div>

## 1. About this guide

This guide walks through every step of the document-control workflow as it appears on screen (chapters 2–12), then
through your profile and each management, quality-event, supplier and customer module (chapters 13–30). All screenshots come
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
| Administrator (Adi Admin) | Invite employees by e-mail, assign roles, disable users who leave; HR/Admin for the org chart | — |

In the other modules the same demo users take these roles (all are **demo choices**: the real assignment is a decision
for the company and is made by the administrator):

| Module | Asha Author | Chetan Checker | Ravi Reviewer | Aarti Approver | Dev Controller |
|---|---|---|---|---|---|
| Change control | Initiator | QA assessor | Production assessor | QA Head (approve, close) | Administrator |
| Policy & objectives | — | — | — | Top management (publishes policy) | Management Representative |
| Suppliers | Purchase / SCM | Evaluator | — | QA approval | Administrator |
| NCR & CAPA | Raises NCRs, CAPA owner | QA (evaluate, disposition, approve plans) | CAPA owner, internal auditor | QA Head (critical NCRs, CAPA closure, audit programme) | Administrator |
| Complaints & notices | Customer service | QA (investigate, close; raises notices) | — | Regulatory affairs, notice approver | Administrator |
| Management review | — | — | — | Chair (signs minutes) | Management Representative |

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

**Creating a user with a temporary password (no e-mail needed).** In the card **Create a user**, enter the name and
e-mail, optionally a **temporary password** (at least 12 characters; leave it empty and the system makes one), and tick
the roles, then click **Create user**. The temporary password appears once in a green box: share it with the person.
At their first sign-in they see **Set your password** and nothing else opens until they choose their own password
(at least 12 characters, different from the temporary one). Afterwards they work normally and can change the password on
their profile. If someone is locked out, **Manage → Issue new temporary password** replaces the old password at once and
asks them to choose their own again. The list marks people who have not yet done so with **Must choose own password**.

**Choosing roles.** Roles are grouped by area (Documents, Quality events, Suppliers, Production and so on). **Select all roles** and **Clear all** act on the whole list, and each area has its own **select all** and **clear**. Hover a role to see its permissions.

**Deleting a user.** Under **Manage → Delete this user**, give a reason. Only a user who never did anything can be deleted (their sign-in goes too, and the e-mail address can be reused). Anyone with history must be disabled instead, so their record stays attributable. You cannot delete yourself.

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

## 13. My profile

Click your name at the bottom of the menu to open **My profile**. Here you can:

- change your **display name**. It is shown on tasks, records and signatures; earlier signatures keep your user id,
  so history stays attributable. The change is written to the audit trail;
- change your **password**. You need the current one; the new one must have at least 12 characters, and you are
  signed out on your other devices. This password is also your **e-signature** password;
- see your **roles** and what each one allows. Roles are assigned by an administrator.

Your e-mail address is your sign-in name; only an administrator can change it.

![My profile](screenshots/30-profile.png)

The **dashboard** lists everything waiting for you across all modules: documents, training, changes, quality events,
complaints and notices.

![Dashboard with tasks from every module](screenshots/31-dashboard-phase2.png)

## 14. Change control (ISO 13485 4.1.4, 5.4.2)

**Changes** holds every planned change: process, design, artwork, test method, equipment location or facility.

![Change register](screenshots/32-changes.png)

1. **Raise** (initiator): type, description, reason, impacted processes and clauses, risk assessment, target date,
   resources. The change is numbered (e.g. RGI-CC-001). **Submit** it with your signature.
2. **Impact assessment**: each function the change type requires (e.g. QA, Production) signs its assessment of the
   impact on the QMS and on the device, and says whether an authority must be told.
3. **QA disposition** (QA Head): approval is possible only when every function has assessed. Approval creates the
   action checklist of the change type (revise documents, train, validate). An action can name a document number: it
   completes itself when a new revision of that document becomes effective.
4. **Close** (QA Head): only when every action is done or cancelled, with closure evidence and a signature. A closed
   change can no longer be changed.

![A change with its assessments and actions](screenshots/33-change.png)

## 15. Quality policy and objectives (ISO 13485 5.3, 5.4.1)

**Quality policy.** Top management publishes the policy as a signed, numbered version. Everyone is notified and
confirms *I have read and understood the quality policy*; the page shows who has and has not confirmed.

![Quality policy](screenshots/34-policy.png)

**Quality objectives.** The Management Representative defines each objective with its KPI, unit, whether higher or
lower is better, the target, the owner, the measurement period and the timeline. Owners record a value per period; a
second value for the same period is a correction and needs a reason (the earlier value stays visible). Each period is
rated against the target. An amber band and an alert after several red periods are optional rules.

![Objectives dashboard](screenshots/36-objectives.png)

![One objective with its values](screenshots/35-objective.png)

## 16. Organisation and internal communication (ISO 13485 5.5)

**Organisation** shows the org chart (positions, reporting lines, holders) and the RACI matrix. A holder who lacks a
system role the position needs is flagged. The QA Head approves the org chart and RACI as a signed version (after an
organisation change or at the annual review); top management appoints the **Management Representative** with a
signature.

![Organisation](screenshots/37-organisation.png)

**Communication** is the log of internal meetings and notices with their decisions. Entries cannot be edited; a
correction is a new entry that names the corrected one and gives a reason.

![Communication log](screenshots/38-communications.png)

## 17. Suppliers (ISO 13485 4.1.5, 7.4)

SAP stays the vendor master; the QMS keeps the quality view, linked by the SAP Business Partner code.

![Approved Vendor List](screenshots/39-suppliers.png)

- **Register** (Purchase / SCM): name, SAP code, contact, class with a written reason.
- **Approval per scope**: a supplier is approved for a material category or an outsourced process (e.g. EtO
  sterilization), not globally. QA approves, makes conditional, suspends, releases, disqualifies or discontinues, each
  with a signature and, except approval, a reason. Approval is blocked until the supplier has a class and, when the
  class requires one, an effective quality agreement covers that scope.
- **Quality agreements**: drafted by SCM, made effective, reviewed and terminated by QA with signatures; the review
  date comes from the class.
- **Evaluations**: a 0–100 score per criterion, weighted total, signed; the next evaluation is scheduled from the
  class.

![A supplier](screenshots/40-supplier.png)

## 18. Nonconformance (ISO 13485 8.3)

**NCR & CAPA** shows your quality tasks, the NCR register and the CAPA register.

![NCR & CAPA](screenshots/41-quality.png)

1. **Raise** (anyone): what is wrong, stage, product, lot, quantity, severity. QA is notified.
2. **Evaluate** (QA, signed): investigation needed (justify if not), external party to notify; for problems found
   after delivery, the customer-notification and field-action assessment is mandatory.
3. **Disposition** (signed, by whoever the severity requires): use as is (concession, with justification and
   confirmation that regulatory requirements are met), rework (with the approved procedure), reject, or return to
   supplier.
4. **Rework re-verification** against the original acceptance criteria, when reworked.
5. **Close** (QA, signed): blocked until a CAPA exists when the severity requires one and any rework has passed.

![A nonconformance](screenshots/42-ncr.png)

## 19. CAPA (ISO 13485 8.5.2, 8.5.3)

1. **Raise** from an NCR (button on the NCR page) or from a complaint, audit, data analysis or other source, with an
   owner.
2. **Investigation** (owner): root-cause method and cause, and the planned actions. **Submit plan** is refused
   without both.
3. **Plan review** (QA, signed): approve, or return to investigation with a reason.
4. **Implementation**: owners complete actions with evidence; reminders on the due dates. **Implementation complete**
   schedules the effectiveness check.
5. **Effectiveness check** (QA, signed): not possible before its date. *Not effective* re-opens the CAPA and tells the
   owner.
6. **Close** (QA Head, signed).

![A CAPA](screenshots/43-capa.png)

## 20. Internal audits (ISO 13485 8.2.4)

**Internal audits** shows the programme for a year with overdue audits, findings by grade and open CAPAs.

![Audit programme](screenshots/44-audits.png)

- **Plan** (QA Head): scope, ISO clauses, date, auditor and auditees. The auditor must be qualified and can never be
  one of the auditees.
- **Start** (auditor): signs a declaration of independence.
- **Conduct**: answer checklist questions with the evidence seen; record findings (observation, minor NC, major NC).
- **Report** (auditor, signed): raises a CAPA for every minor or major NC and tells the auditees.
- **Close** (QA Head, signed): only when every CAPA from the audit is closed.

![An audit](screenshots/45-audit.png)

## 21. Complaints and regulatory reporting (ISO 13485 8.2.2, 8.2.3)

![Complaints](screenshots/46-complaints.png)

1. **Log** (customer service): customer, product, lot, what happened, and the date the company became aware.
2. **Investigate** (QA, signed): justify when not investigated; otherwise root cause; outside party informed; CAPA
   number.
3. **Reportability** (regulatory affairs, signed): answer the screening questions and decide. A reportable complaint
   creates a report per chosen authority, due a set number of days after the awareness date.
4. **Response** to the customer (QA).
5. **Close** (QA, signed): only after the decision, every report submitted and the response recorded.

![A complaint](screenshots/47-complaint.png)

Each **regulatory report** is submitted with a signature, the authority's reference and proof, then acknowledged and
closed. A field safety corrective action can be recorded. Late and overdue reports are flagged.

![A regulatory report](screenshots/48-report.png)

> The screening questions and report types in the demo are marked "(demo)". Regulatory affairs must replace them with
> the real criteria and deadlines before use.

## 22. Advisory notices and recall (ISO 13485 8.3.3, 7.2.3)

Notices can be raised at any time and depend on no other module.

1. **Raise**: type (advisory notice, recall, field safety notice, mock recall), reason, products, lots, action
   required of customers.
2. **Distribution list**: the customers who received the product, with contact and quantity (while a draft).
3. **Approve** and **Issue** (signed).
4. **Follow up**: each customer's acknowledgement, or why none can be obtained; each authority notified.
5. **Close** (signed) with an effectiveness summary, only when every recipient is answered.

![A recall](screenshots/49-notice.png)

## 23. Management review (ISO 13485 5.6)

1. **Plan** (Management Representative): meeting date, period covered, chair (top management), attendees.
2. **Compile from all modules**: fills the twelve required inputs (5.6.2 a–l) for the period from complaints, reports,
   audits, supplier performance, nonconformances, CAPAs, objectives, changes and earlier review actions. Add a note
   to every input that has no data.
3. **Decisions**: recorded under the four outputs of 5.6.3 (a–d), each with actions, owners and due dates.
4. **Approve the minutes** (chair, signed): only when every input is covered and a decision exists. The pack and the
   minutes are then frozen.
5. **Close** when every action is done. The next review shows how these actions ended (input i).

![A management review](screenshots/50-review.png)

## 24. Equipment and calibration (ISO 13485 7.6, 6.3)

1. **Register** each instrument or machine (Engineer): type, location, calibration interval, whether it measures.
2. **Calibration** results are recorded with the certificate and the next due date. An instrument with an overdue or
   failed calibration is shown as *not usable*.
3. **Maintenance** is planned and recorded the same way.
4. **Impact assessment**: a failed calibration asks QA to assess the products measured since the last good one.

![The equipment register](screenshots/51-equipment.png)

![One instrument](screenshots/52-equipment-item.png)

## 25. Environment monitoring (ISO 13485 6.4)

Areas (such as the ISO 7 cleanroom) have parameters with limits. Readings are entered per area; a reading outside its
limits opens an **excursion** that QA must assess and close. The trend of readings is shown per parameter. Entry to an
area can be checked against open excursions.

![Environment areas](screenshots/53-environment.png)

![An excursion](screenshots/54-excursion.png)

## 26. Validation (ISO 13485 7.5.6, 7.5.7, 4.1.6)

Processes, software and sterile-barrier packaging are validated under a plan with required stages (for example
IQ, OQ, PQ). Each stage records its protocol, result and evidence. **Approval** (signed) is possible only when every
required stage has passed. A validated item shows its **revalidation date**, and a change can reopen it.

![Validation register](screenshots/55-validation.png)

![One validation](screenshots/56-validation-item.png)

## 27. Production and traceability (ISO 13485 7.5.1, 7.5.9, 8.2.6)

1. **Open a batch** for a product (Production). The batch gets a lot number and starts in **quarantine**.
2. **Record the steps** in the order of the route. Each step is signed with your password. A step is refused if the
   equipment you name is not registered or not usable, or if the step's process is not validated.
3. **Deviations**: a value outside its acceptance range is recorded and QA is told. QA resolves each one with a
   decision and an NCR number.
4. **Materials**: record the material lots used.
5. **Complete** the batch with the quantities produced and rejected.
6. **QA release** (signed), or reject. Release is refused while a deviation is open or the lot is on hold.
7. **Dispatch**: only a released lot can be shipped. The batch page lists every customer who received it, which is the
   list a recall needs.

![The production page](screenshots/57-production.png)

![A batch record](screenshots/58-batch.png)

## 28. Lots, holds and links between modules

- Every lot has one status for the whole system: quarantine, released or rejected. A **hold** blocks release and
  dispatch and can come from any module.
- A **nonconformance** whose lot number is a registered lot puts that lot on hold. Closing it lifts the hold; a
  *reject* or *return to supplier* decision also rejects the lot. Cancelling it lifts the hold.
- A draft **recall or advisory notice** has *Fill from traceability*: it adds the customers who received its lots, with
  quantities. Complete their contact details afterwards.
- A **complaint** whose lot matches a batch links to its batch record.

## 29. Design and development (ISO 13485 7.3)

Design control is an option each company switches on, because it depends on whether 7.3 is in the scope of its
quality system.

1. **New project** (project manager): product, intended use, manager and the **plan**: stages (end a line with * for a
   design review point), responsibilities and resources.
2. **Inputs**: requirements with their source. The approver signs each one; an approved input is frozen.
3. **Outputs**: specifications and documents, each naming the inputs it covers, approved with a signature.
4. **Approve the plan** (signed): development starts. Inputs and outputs can still be added.
5. **Reviews, verification, validation, transfer** (signed, never edited): a review per stage, a verification per
   input (with the reason for the sample size), a validation (with the reason the product is representative) and the
   transfer items.
6. **Design changes**: proposed with their significance and effect on delivered product and risk, then approved or
   rejected with a signature. Approval is passed on to change control.
7. **Complete** (approver, signed): refused, with the reasons shown, until every approved input has an output and a
   passing verification, validation passed, every review point has a "proceed" review, transfer items passed and no
   change waits for a decision.

The **Traceability** table shows each input with its outputs and verification result.

![The design projects](screenshots/59-design.png)

![A design project](screenshots/60-design-project.png)

## 30. Questions and limits of this prototype

- Demo data only. Multi-factor sign-in is not built yet.
- Training-matrix and training-rule settings have no screens yet; they are set up by the administrator. The same holds
  for change types, supplier classes and criteria, NCR severities, complaint screening questions, report types,
  equipment types, environment parameters, validation stages and production routes.
- Values the company has not decided yet (Head of Quality questions) are demo settings and are marked as such. The
  demo product, route and limits are illustrations, not Reach Global's real ones.
- Not built yet: SAP connection (incoming inspection, PO check), labelling and UDI, and the risk management file.
- Report problems with a screenshot and the time they happened. Every action is in the audit trail.
