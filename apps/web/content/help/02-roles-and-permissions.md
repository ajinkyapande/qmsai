# Roles and permissions

## The idea
The system never asks "are you the QA manager?". It asks "do you hold the **permission** to do this?". A **role** is a named bundle of permissions (for example *QA (batch release)* contains the permissions to resolve deviations and release batches). A **user** has one or more roles. This lets each company name its roles and split duties its own way.

## Who creates and assigns roles
- **Administrators** (permission `kernel.user.admin`) use the **Users** screen to invite people, give them roles, change their roles (with a reason) and disable or enable them. Every change is in the audit trail.
- **Defining a new role** (what it is called and which permissions it contains) is done when the company is set up. There is **no screen for it yet**: it is part of onboarding. The demo seeds the roles listed below. To change what a role contains, ask the platform team.
- **Document controller** (`doc.admin`) sets up documents: document types and numbering, retention rules, document access, QMS scope, imports.
- Each module has its own **administrator** permission (`....admin`) for module settings such as numbering, severity classes, evaluation criteria and reminder days. In the demo the document controller holds them all.
- **Settings the company must decide** (pass marks, retention periods, supplier classes, limits) are per company. In the demo they are examples marked "(demo)".

## Separation of duties (the rules the system enforces)
- A person **cannot check or approve their own document**: the preparer, checker and approver are different people with different permissions, and a refusal shows "missing permission …".
- An **auditor cannot be an auditee** of the same audit.
- A **trainer cannot verify their own training**.
- **QA**, not production, resolves deviations and releases batches.
- Permissions are checked on the **server** for every action, whatever the screen shows. If a button is visible but you lack the permission, the click is refused with a message.

## Who sees what
Every signed-in person can **open** every module screen (read access), except the administration screens. What differs is the **action buttons** (for example only some roles see "+ Register supplier") and what the system lets a click do. The administration screens (Users, Document access, Retention, Import, QMS scope) open only for the roles that hold the matching permission; others are sent to the dashboard with an explanation.

## The demo users

| Demo user | Job in the demo | Main roles |
|---|---|---|
| admin (Adi Admin) | Administrator: invites users and assigns roles; HR/Admin for the organisation | Administrator, HR/Admin |
| author (Asha Author) | Prepares documents; production operator; purchasing; customer service; project manager; owner of actions | Author, Change initiator, Purchase/SCM, Production, Customer service, Design project manager, CAPA owner |
| checker (Chetan Checker) | Checks documents; QA; calibration; evaluator | Checker, QA impact assessor, QC/metrology, QA (NCR & CAPA), Supplier evaluator, Design reviewer |
| approver (Aarti Approver) | Approves documents; QA Head; top management; regulatory affairs; QA release | Approver, QA Head, Top management, Regulatory affairs, QA (batch release), QA (validation) |
| reviewer (Ravi Reviewer) | Periodic reviewer; engineering; auditor; validation | Periodic reviewer, Engineering, Internal auditor, Validation/engineering, Production impact assessor |
| trainer (Tara Trainer) | Writes training tests; verifies training | Trainer |
| controller (Dev Controller) | Document controller; Management Representative; administrator of each module's settings | Document controller, Management Representative, module administrators |

## Responsibilities of each role
Every role below has dedicated responsibilities. A person with several roles has all of them. Each module topic also has a **Who can do what** table.

### Administration

**Administrator** (demo: admin)
- **Responsible for:** Keeps the list of people who may use the system. Invites or creates users (with a temporary password), gives and changes their roles with a reason, issues new temporary passwords, and disables people who leave.
- **Works in:** Users
- **Kept separate:** Cannot approve documents or any quality record unless also given those roles. Cannot disable or remove the administrator rights of their own account.
- **Permissions held:** `kernel.user.admin`

### Documents

**Document controller** (demo: controller)
- **Responsible for:** Sets up controlled documents: numbering and types, retention periods, who may see which documents, the QMS scope, and imports of existing SOPs. Can read older revisions.
- **Works in:** Document access, Retention, Import, QMS scope; Documents
- **Kept separate:** Does not author, check or approve documents unless also given those roles.
- **Permissions held:** `doc.admin`, `doc.revision.view_superseded`

**Author** (demo: author)
- **Responsible for:** Creates and writes documents, fills every section, and submits them (signs *Prepared*). Also the usual person who starts a document from the Documents page.
- **Works in:** Documents
- **Kept separate:** Cannot check or approve what they wrote.
- **Permissions held:** `doc.document.create`, `doc.revision.author`

**Checker** (demo: checker)
- **Responsible for:** Reads submitted documents and either checks them (signs *Checked*) or returns them with a reason.
- **Works in:** Documents
- **Kept separate:** Cannot check a document they prepared.
- **Permissions held:** `doc.revision.check`

**Approver** (demo: approver)
- **Responsible for:** Gives final approval (signs *Approved for issue*), sets the effective date, rejects or withdraws revisions. Can read older revisions.
- **Works in:** Documents
- **Kept separate:** Cannot approve a document they prepared or checked.
- **Permissions held:** `doc.revision.approve`, `doc.revision.view_superseded`

**Periodic reviewer** (demo: reviewer)
- **Responsible for:** Carries out the periodic review of effective documents: no change needed, or a revision needed.
- **Works in:** Documents
- **Kept separate:** Does not approve the resulting revision.
- **Permissions held:** `doc.revision.review`

### Training

**Trainer** (demo: trainer)
- **Responsible for:** Writes the assessment questions for a revision and verifies, with a signature, that trainees passed.
- **Works in:** Documents (question bank), Training
- **Kept separate:** Cannot verify their own training.
- **Permissions held:** `peo.assessment.author`, `peo.training.verify`

**Training administrator** (demo: controller)
- **Responsible for:** Sets the training rules: who must be trained on which documents, and the training settings.
- **Works in:** Training settings
- **Kept separate:** Does not take or verify tests for others.
- **Permissions held:** `peo.admin`

**Staff (trained on SOPs)** (demo: admin, approver, author, checker, controller, reviewer, trainer)
- **Responsible for:** People who must read and be trained on SOPs. Holds no special permission; the role is used to assign training.
- **Works in:** Training
- **Kept separate:** Nothing beyond taking their own assessments.
- **Permissions held:** none (used to assign training)

### Change control

**Change initiator** (demo: author)
- **Responsible for:** Raises a change request, describes it with its reason and risk, and submits it (signs *Change requested*).
- **Works in:** Changes
- **Kept separate:** Cannot approve their own change.
- **Permissions held:** `mgt.change.raise`

**QA impact assessor** (demo: checker)
- **Responsible for:** Signs the QA impact assessment of a change: effect on the QMS, the device and regulatory status.
- **Works in:** Changes
- **Kept separate:** One assessment per function; cannot approve the change.
- **Permissions held:** `mgt.change.assess`

**Production impact assessor** (demo: reviewer)
- **Responsible for:** Signs the Production impact assessment of a change.
- **Works in:** Changes
- **Kept separate:** One assessment per function; cannot approve the change.
- **Permissions held:** `mgt.change.assess`

**QA Head (change disposition)** (demo: approver)
- **Responsible for:** Decides on a change (approve or reject, signed) and closes it with closure evidence once every action is done.
- **Works in:** Changes
- **Kept separate:** Cannot approve before every required function has assessed.
- **Permissions held:** `mgt.change.approve`

**Change control administrator** (demo: controller)
- **Responsible for:** Maintains the change types, which functions must assess each type, and the numbering.
- **Works in:** Settings of change control
- **Kept separate:** Does not decide individual changes.
- **Permissions held:** `mgt.admin`

### Quality system

**Top management (quality policy)** (demo: approver)
- **Responsible for:** Publishes the quality policy with a signature.
- **Works in:** Quality policy
- **Kept separate:** —
- **Permissions held:** `mgt.policy.approve`

**Management Representative (objectives)** (demo: controller)
- **Responsible for:** The Management Representative for objectives: defines quality objectives, sets rating rules and alerts.
- **Works in:** Objectives
- **Kept separate:** Owners, not the MR, record the values.
- **Permissions held:** `mgt.objective.manage`

**HR/Admin (organisation)** (demo: admin)
- **Responsible for:** Maintains positions, who reports to whom, processes and the RACI matrix; also keeps the communication log.
- **Works in:** Organisation, Communication
- **Kept separate:** Cannot approve the organisation.
- **Permissions held:** `mgt.comm.log`, `mgt.org.manage`

**QA Head (organisation approval)** (demo: approver)
- **Responsible for:** Approves the organisation and RACI (signed) as a numbered version.
- **Works in:** Organisation
- **Kept separate:** Cannot maintain the chart they approve.
- **Permissions held:** `mgt.org.approve`

**Communication log** (demo: controller)
- **Responsible for:** Records internal communication and meeting minutes, and corrects entries by adding a correction with a reason.
- **Works in:** Communication
- **Kept separate:** Cannot edit an entry in place.
- **Permissions held:** `mgt.comm.log`

**Management review preparer (MR)** (demo: controller)
- **Responsible for:** Plans management reviews, compiles the pack of inputs from all modules, records decisions, actions and notes, and closes the review.
- **Works in:** Management review
- **Kept separate:** Cannot approve the minutes.
- **Permissions held:** `mgt.review.prepare`

**Management review chair (top management)** (demo: approver)
- **Responsible for:** Chairs the management review and approves the minutes with a signature.
- **Works in:** Management review
- **Kept separate:** Cannot approve minutes while an input lacks data or a note.
- **Permissions held:** `mgt.review.approve`

### Quality events

**May raise nonconformances** (demo: admin, approver, author, checker, controller, reviewer, trainer)
- **Responsible for:** Any employee who notices a problem and raises a nonconformance report.
- **Works in:** NCR & CAPA
- **Kept separate:** Cannot evaluate or close it.
- **Permissions held:** `qev.nc.raise`

**QA (NCR & CAPA)** (demo: checker)
- **Responsible for:** Evaluates nonconformances, decides what to do with the product (use as is, rework, reject, return), closes them, raises CAPAs and verifies CAPA plans and effectiveness.
- **Works in:** NCR & CAPA
- **Kept separate:** Critical-severity dispositions and CAPA closure belong to the QA Head.
- **Permissions held:** `qev.capa.raise`, `qev.capa.verify`, `qev.nc.close`, `qev.nc.disposition`, `qev.nc.evaluate`

**QA Head (critical NCR, CAPA closure, audit programme)** (demo: approver)
- **Responsible for:** Decides critical nonconformances, closes CAPAs, and runs the internal audit programme (plans and closes audits).
- **Works in:** NCR & CAPA, Internal audits
- **Kept separate:** Cannot close a CAPA whose effectiveness has not been confirmed.
- **Permissions held:** `qev.audit.manage`, `qev.capa.close`, `qev.capa.raise`, `qev.nc.disposition`, `qev.nc.disposition.critical`

**CAPA owner** (demo: author, reviewer)
- **Responsible for:** Owns a CAPA: finds the root cause, plans and carries out the actions with evidence, and marks implementation complete.
- **Works in:** NCR & CAPA
- **Kept separate:** Cannot approve their own plan or close the CAPA.
- **Permissions held:** `qev.capa.work`

**Quality events administrator** (demo: controller)
- **Responsible for:** Sets numbering, severity classes and the delay before effectiveness checks.
- **Works in:** Settings of quality events
- **Kept separate:** Does not handle individual records.
- **Permissions held:** `qev.admin`

**Internal auditor (qualified)** (demo: reviewer)
- **Responsible for:** Carries out internal audits: declares independence, builds and answers the checklist, records findings and issues the signed report.
- **Works in:** Internal audits
- **Kept separate:** Cannot audit their own work: they cannot also be an auditee.
- **Permissions held:** `qev.audit.perform`

### Complaints and notices

**Customer service (complaint logging)** (demo: author)
- **Responsible for:** Logs customer complaints with product, lot, dates and description.
- **Works in:** Complaints
- **Kept separate:** Cannot investigate or close them.
- **Permissions held:** `cus.complaint.log`

**QA (complaint investigation and closure)** (demo: checker)
- **Responsible for:** Investigates complaints (root cause), records the reply to the customer, and closes or cancels the complaint.
- **Works in:** Complaints
- **Kept separate:** Cannot close while a required report is not submitted.
- **Permissions held:** `cus.complaint.close`, `cus.complaint.investigate`

**Regulatory affairs (reportability, reports)** (demo: approver)
- **Responsible for:** Decides whether a complaint is reportable (signed, with rationale) and submits and tracks reports to authorities against their deadlines.
- **Works in:** Complaints, Reports
- **Kept separate:** Deadlines come from Regulatory Affairs' own confirmed values.
- **Permissions held:** `cus.report.submit`, `cus.reportability.decide`

**Complaint handling administrator** (demo: controller)
- **Responsible for:** Sets complaint numbering, screening questions and report types with their deadlines.
- **Works in:** Settings of complaints
- **Kept separate:** Does not decide individual complaints.
- **Permissions held:** `cus.admin`

**Advisory notice coordinator** (demo: checker)
- **Responsible for:** Raises advisory notices and recalls, builds the distribution list (including from traceability) and records acknowledgements and authorities notified.
- **Works in:** Notices & recall
- **Kept separate:** Cannot approve or issue the notice.
- **Permissions held:** `cus.notice.raise`

**Advisory notice approver** (demo: approver)
- **Responsible for:** Approves and issues notices and recalls with a signature, and closes them once every recipient has answered.
- **Works in:** Notices & recall
- **Kept separate:** Cannot close before every recipient is answered.
- **Permissions held:** `cus.notice.approve`

### Suppliers

**Purchase / SCM (suppliers)** (demo: author)
- **Responsible for:** Registers suppliers with class and rationale, requests approval for scopes and drafts quality agreements.
- **Works in:** Suppliers
- **Kept separate:** Cannot approve a supplier or make an agreement effective.
- **Permissions held:** `sup.supplier.manage`

**QA supplier approval** (demo: approver)
- **Responsible for:** QA's decision on suppliers: makes agreements effective, approves, conditions, suspends, releases, disqualifies or discontinues (all signed).
- **Works in:** Suppliers
- **Kept separate:** Cannot approve without a class and, where required, an effective agreement.
- **Permissions held:** `sup.supplier.approve`

**Supplier evaluator** (demo: checker)
- **Responsible for:** Signs the periodic weighted evaluation of a supplier.
- **Works in:** Suppliers
- **Kept separate:** Cannot approve or disqualify.
- **Permissions held:** `sup.evaluate`

**Supplier quality administrator** (demo: controller)
- **Responsible for:** Sets supplier classes, scopes and evaluation criteria and weights.
- **Works in:** Settings of suppliers
- **Kept separate:** Does not approve individual suppliers.
- **Permissions held:** `sup.admin`

### Equipment

**Engineering / maintenance** (demo: reviewer)
- **Responsible for:** Registers machines and instruments, sets intervals, records maintenance and breakdowns, takes equipment out of service, returns it, retires it.
- **Works in:** Equipment
- **Kept separate:** Cannot return equipment to service before QA signs the impact assessment.
- **Permissions held:** `eqp.equipment.manage`, `eqp.maintain`

**QC / metrology (calibration)** (demo: checker)
- **Responsible for:** Records calibrations with certificate, as found and as left readings.
- **Works in:** Equipment
- **Kept separate:** Cannot assess product impact.
- **Permissions held:** `eqp.calibrate`

**QA (equipment impact assessment, excursion disposition)** (demo: approver)
- **Responsible for:** Signs impact assessments of out-of-tolerance equipment and the disposition of cleanroom excursions.
- **Works in:** Equipment, Environment
- **Kept separate:** Action-limit excursions need an NCR number.
- **Permissions held:** `eqp.excursion.disposition`, `eqp.impact.assess`

**Environment monitoring team** (demo: reviewer)
- **Responsible for:** Records cleanroom readings and entry checks.
- **Works in:** Environment
- **Kept separate:** Cannot disposition an excursion.
- **Permissions held:** `eqp.monitor`

**Equipment administrator** (demo: controller)
- **Responsible for:** Sets equipment numbering and reminder days.
- **Works in:** Settings of equipment
- **Kept separate:** Does not record calibrations.
- **Permissions held:** `eqp.admin`

### Validation

**Validation / engineering** (demo: reviewer)
- **Responsible for:** Registers validated processes and software, records signed validation stages, records new versions and triggers revalidation, retires items.
- **Works in:** Validation
- **Kept separate:** Cannot approve a validation.
- **Permissions held:** `val.execute`, `val.manage`

**QA (validation approval)** (demo: approver)
- **Responsible for:** QA's approval of a validation (signed).
- **Works in:** Validation
- **Kept separate:** Cannot approve before every required stage has passed.
- **Permissions held:** `val.approve`

**Validation administrator** (demo: controller)
- **Responsible for:** Sets validation numbering and reminder days.
- **Works in:** Settings of validation
- **Kept separate:** Does not approve validations.
- **Permissions held:** `val.admin`

### Production

**Production (open, record)** (demo: author)
- **Responsible for:** Opens batches, records steps with values and equipment, records materials, completes batches and records dispatches.
- **Works in:** Production
- **Kept separate:** Cannot resolve deviations or release batches.
- **Permissions held:** `ops.batch.open`, `ops.batch.record`, `ops.dispatch`

**QA (deviations, batch release)** (demo: approver)
- **Responsible for:** Resolves deviations with a decision and an NCR number, and releases or rejects batches (signed).
- **Works in:** Production
- **Kept separate:** Cannot release while a deviation is open or the lot is on hold.
- **Permissions held:** `ops.deviation.resolve`, `ops.release`

**Production administrator** (demo: controller)
- **Responsible for:** Sets batch numbering, products and their routes.
- **Works in:** Settings of production
- **Kept separate:** Does not record batches.
- **Permissions held:** `ops.admin`

### Design

**Design project manager** (demo: author)
- **Responsible for:** Creates design projects, records inputs, outputs, transfer items and design changes.
- **Works in:** Design
- **Kept separate:** Cannot approve inputs, outputs, the plan or completion.
- **Permissions held:** `ddv.manage`

**Design reviewer (reviews, V&V)** (demo: checker)
- **Responsible for:** Records design reviews, verification and validation with signatures.
- **Works in:** Design
- **Kept separate:** Cannot approve the project.
- **Permissions held:** `ddv.review`

**Design approver** (demo: approver)
- **Responsible for:** Approves the plan, inputs, outputs, design changes and project completion (signed).
- **Works in:** Design
- **Kept separate:** Cannot complete the project until the design file is whole.
- **Permissions held:** `ddv.approve`

**Design control administrator** (demo: controller)
- **Responsible for:** Sets design project numbering.
- **Works in:** Settings of design
- **Kept separate:** Does not approve projects.
- **Permissions held:** `ddv.admin`


## All demo roles

| Role | Permissions it contains | Demo users who have it |
|---|---|---|
| Administrator | `kernel.user.admin` | admin |
| Advisory notice approver | `cus.notice.approve` | approver |
| Advisory notice coordinator | `cus.notice.raise` | checker |
| Approver | `doc.revision.approve`, `doc.revision.view_superseded` | approver |
| Author | `doc.document.create`, `doc.revision.author` | author |
| CAPA owner | `qev.capa.work` | author, reviewer |
| Change control administrator | `mgt.admin` | controller |
| Change initiator | `mgt.change.raise` | author |
| Checker | `doc.revision.check` | checker |
| Communication log | `mgt.comm.log` | controller |
| Complaint handling administrator | `cus.admin` | controller |
| Customer service (complaint logging) | `cus.complaint.log` | author |
| Design approver | `ddv.approve` | approver |
| Design control administrator | `ddv.admin` | controller |
| Design project manager | `ddv.manage` | author |
| Design reviewer (reviews, V&V) | `ddv.review` | checker |
| Document controller | `doc.admin`, `doc.revision.view_superseded` | controller |
| Engineering / maintenance | `eqp.equipment.manage`, `eqp.maintain` | reviewer |
| Environment monitoring team | `eqp.monitor` | reviewer |
| Equipment administrator | `eqp.admin` | controller |
| HR/Admin (organisation) | `mgt.comm.log`, `mgt.org.manage` | admin |
| Internal auditor (qualified) | `qev.audit.perform` | reviewer |
| Management Representative (objectives) | `mgt.objective.manage` | controller |
| Management review chair (top management) | `mgt.review.approve` | approver |
| Management review preparer (MR) | `mgt.review.prepare` | controller |
| May raise nonconformances | `qev.nc.raise` | admin, approver, author, checker, controller, reviewer, trainer |
| Periodic reviewer | `doc.revision.review` | reviewer |
| Production (open, record) | `ops.batch.open`, `ops.batch.record`, `ops.dispatch` | author |
| Production administrator | `ops.admin` | controller |
| Production impact assessor | `mgt.change.assess` | reviewer |
| Purchase / SCM (suppliers) | `sup.supplier.manage` | author |
| QA (complaint investigation and closure) | `cus.complaint.close`, `cus.complaint.investigate` | checker |
| QA (deviations, batch release) | `ops.deviation.resolve`, `ops.release` | approver |
| QA (equipment impact assessment, excursion disposition) | `eqp.excursion.disposition`, `eqp.impact.assess` | approver |
| QA (NCR & CAPA) | `qev.capa.raise`, `qev.capa.verify`, `qev.nc.close`, `qev.nc.disposition`, `qev.nc.evaluate` | checker |
| QA (validation approval) | `val.approve` | approver |
| QA Head (change disposition) | `mgt.change.approve` | approver |
| QA Head (critical NCR, CAPA closure, audit programme) | `qev.audit.manage`, `qev.capa.close`, `qev.capa.raise`, `qev.nc.disposition`, `qev.nc.disposition.critical` | approver |
| QA Head (organisation approval) | `mgt.org.approve` | approver |
| QA impact assessor | `mgt.change.assess` | checker |
| QA supplier approval | `sup.supplier.approve` | approver |
| QC / metrology (calibration) | `eqp.calibrate` | checker |
| Quality events administrator | `qev.admin` | controller |
| Regulatory affairs (reportability, reports) | `cus.report.submit`, `cus.reportability.decide` | approver |
| Staff (trained on SOPs) | (none: used for training assignment) | admin, approver, author, checker, controller, reviewer, trainer |
| Supplier evaluator | `sup.evaluate` | checker |
| Supplier quality administrator | `sup.admin` | controller |
| Top management (quality policy) | `mgt.policy.approve` | approver |
| Trainer | `peo.assessment.author`, `peo.training.verify` | trainer |
| Training administrator | `peo.admin` | controller |
| Validation / engineering | `val.execute`, `val.manage` | reviewer |
| Validation administrator | `val.admin` | controller |

## All permissions

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `cus.admin` | Configure numbering, screening questions and report types / deadlines | Complaint handling administrator (controller) |
| `cus.complaint.close` | Close or cancel complaints (QA) | QA (complaint investigation and closure) (checker) |
| `cus.complaint.investigate` | Investigate complaints and record the customer response (QA) | QA (complaint investigation and closure) (checker) |
| `cus.complaint.log` | Log customer complaints (customer service) | Customer service (complaint logging) (author) |
| `cus.notice.approve` | Approve, issue and close advisory notices / recalls (Q-022) | Advisory notice approver (approver) |
| `cus.notice.raise` | Raise advisory notices / recalls and track recipients and authorities | Advisory notice coordinator (checker) |
| `cus.report.submit` | Submit and track regulatory reports (regulatory affairs) | Regulatory affairs (reportability, reports) (approver) |
| `cus.reportability.decide` | Decide reportability (regulatory affairs) | Regulatory affairs (reportability, reports) (approver) |
| `ddv.admin` | Configure design-project numbering | Design control administrator (controller) |
| `ddv.approve` | Approve plans, inputs, outputs, design changes and project completion | Design approver (approver) |
| `ddv.manage` | Create design projects, record inputs, outputs, transfer and design changes (project manager) | Design project manager (author) |
| `ddv.review` | Record design reviews, verification and validation | Design reviewer (reviews, V&V) (checker) |
| `doc.admin` | Administer document types, templates and settings | Document controller (controller) |
| `doc.document.create` | Create documents | Author (author) |
| `doc.revision.approve` | Approve and withdraw revisions | Approver (approver) |
| `doc.revision.author` | Prepare and edit draft revisions | Author (author) |
| `doc.revision.check` | Check (review) revisions | Checker (checker) |
| `doc.revision.review` | Complete periodic reviews of effective revisions | Periodic reviewer (reviewer) |
| `doc.revision.view_superseded` | See superseded (older) revisions of documents | Approver (approver); Document controller (controller) |
| `eqp.admin` | Configure equipment numbering and reminders | Equipment administrator (controller) |
| `eqp.calibrate` | Record signed calibrations (QC / metrology) | QC / metrology (calibration) (checker) |
| `eqp.equipment.manage` | Register equipment, set intervals, take out of service, return to service, retire (Engineering) | Engineering / maintenance (reviewer) |
| `eqp.excursion.disposition` | Sign environment excursion dispositions (QA Head) | QA (equipment impact assessment, excursion disposition) (approver) |
| `eqp.impact.assess` | Sign impact assessments of out-of-tolerance or overdue equipment (QA) | QA (equipment impact assessment, excursion disposition) (approver) |
| `eqp.maintain` | Record preventive maintenance and breakdowns (Maintenance) | Engineering / maintenance (reviewer) |
| `eqp.monitor` | Record environment readings and entry checks (monitoring team) | Environment monitoring team (reviewer) |
| `kernel.user.admin` | Invite users, assign roles, disable and enable users (administrator) | Administrator (admin) |
| `mgt.admin` | Configure change types, assessing functions and numbering | Change control administrator (controller) |
| `mgt.change.approve` | Approve, reject and close changes (QA Head) | QA Head (change disposition) (approver) |
| `mgt.change.assess` | Assess the impact of changes for a function | Production impact assessor (reviewer); QA impact assessor (checker) |
| `mgt.change.raise` | Raise change requests | Change initiator (author) |
| `mgt.comm.log` | Record internal communications and meeting minutes | Communication log (controller); HR/Admin (organisation) (admin) |
| `mgt.objective.manage` | Define quality objectives and their settings (Management Representative) | Management Representative (objectives) (controller) |
| `mgt.org.approve` | Approve the org chart and RACI matrix (QA Head) | QA Head (organisation approval) (approver) |
| `mgt.org.manage` | Maintain positions, processes and the RACI matrix (HR/Admin) | HR/Admin (organisation) (admin) |
| `mgt.policy.approve` | Publish the quality policy (top management) | Top management (quality policy) (approver) |
| `mgt.review.approve` | Chair management reviews and approve the minutes (top management) | Management review chair (top management) (approver) |
| `mgt.review.prepare` | Plan management reviews, compile the pack, record outputs and actions (Management Representative) | Management review preparer (MR) (controller) |
| `ops.admin` | Configure batch numbering, products and routes | Production administrator (controller) |
| `ops.batch.open` | Open batches (planning / production supervisor) | Production (open, record) (author) |
| `ops.batch.record` | Record batch steps, materials and completion (production) | Production (open, record) (author) |
| `ops.deviation.resolve` | Resolve batch deviations (QA) | QA (deviations, batch release) (approver) |
| `ops.dispatch` | Record dispatches (warehouse) | Production (open, record) (author) |
| `ops.release` | Release or reject batches (QA) | QA (deviations, batch release) (approver) |
| `peo.admin` | Configure training settings and the training matrix | Training administrator (controller) |
| `peo.assessment.author` | Write question banks for revisions | Trainer (trainer) |
| `peo.training.verify` | Verify training as trainer | Trainer (trainer) |
| `qev.admin` | Configure numbering, severity classes and the effectiveness-check delay | Quality events administrator (controller) |
| `qev.audit.manage` | Plan the audit programme and close audits (QA Head) | QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.audit.perform` | Conduct internal audits (qualified auditor) | Internal auditor (qualified) (reviewer) |
| `qev.capa.close` | Close CAPAs (QA Head) | QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.capa.raise` | Raise CAPAs | QA (NCR & CAPA) (checker); QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.capa.verify` | Approve or return CAPA plans, verify effectiveness, cancel (QA) | QA (NCR & CAPA) (checker) |
| `qev.capa.work` | Work on CAPAs: root cause, actions, submit plan, complete implementation (owner) | CAPA owner (author, reviewer) |
| `qev.nc.close` | Close NCRs (QA) | QA (NCR & CAPA) (checker) |
| `qev.nc.disposition` | Disposition NCRs of severities that name this permission | QA (NCR & CAPA) (checker); QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.nc.disposition.critical` | Disposition critical-severity NCRs (QA Head) | QA Head (critical NCR, CAPA closure, audit programme) (approver) |
| `qev.nc.evaluate` | Evaluate NCRs, record rework re-verification, cancel NCRs (QA) | QA (NCR & CAPA) (checker) |
| `qev.nc.raise` | Raise nonconformance reports | May raise nonconformances (admin, approver, author, checker, controller, reviewer, trainer) |
| `sup.admin` | Configure supplier classes, scopes and evaluation criteria | Supplier quality administrator (controller) |
| `sup.evaluate` | Record signed supplier evaluations | Supplier evaluator (checker) |
| `sup.supplier.approve` | Approve, condition, suspend, release, disqualify suppliers; sign agreements (QA) | QA supplier approval (approver) |
| `sup.supplier.manage` | Register suppliers and draft quality agreements (Purchase/SCM) | Purchase / SCM (suppliers) (author) |
| `val.admin` | Configure validation numbering and reminders | Validation administrator (controller) |
| `val.approve` | Approve validations (QA) | QA (validation approval) (approver) |
| `val.execute` | Record signed validation stages and trigger revalidation (Validation / Engineering) | Validation / engineering (reviewer) |
| `val.manage` | Register validated processes and software, change versions, retire (Validation / Engineering) | Validation / engineering (reviewer) |
