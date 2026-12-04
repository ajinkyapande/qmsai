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

## What each role can do, by module
Each module topic has a **Who can do what** table. The complete list of roles follows.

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
