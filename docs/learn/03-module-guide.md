# 3. Module guide

One section per module: what it is for, which ISO clause it answers, the **states** a record moves through (these come straight from the workflow definitions in the code), who does what (**permissions**), and the **interlocks** that stop you.

Reading tip: a **state** is the status badge you see. A **transition** is a button. Some transitions need a **reason**, some need a **signature** (password), and some are blocked by a **gate** (a hard stop that explains why).

How permissions work: the code only asks "does this person hold permission X?". A *role* (Author, QA, Approver…) is a company-defined bundle of permissions, and the demo seed gives the demo users sensible bundles.

---

## Kernel (not a screen, but everything depends on it)
Users and roles, signing in, audit trail, e-signature, workflow engine, numbering, notifications (the bell), files and the lot status. See file 2.

## DOC: Document and record control (ISO 4.2.3, 4.2.4, 4.2.5)
**Screens:** Documents, one document page, External documents, Import, Retention rules, Document access, QMS scope.

**Purpose.** Only approved, current procedures are in use. SOPs are stored as *structured sections* (Purpose, Scope, Definition, Health & Safety, Responsibility, Material, Procedure, Calibrations, Process map, Reference, Cross reference, Annexures, Abbreviations, Revision history), and the page is rendered as the familiar SOP layout and PDF.

**States of a revision:** `draft` → `in_review` → `pending_approval` → `approved` (effective) → `withdrawn` (final).
- Author **submits** (signs "Prepared") → Checker **checks** (signs "Checked") → Approver **approves** (signs "Approved"). A checker or approver can **return/reject** with a reason, which sends it back to draft.
- A revision becomes *effective* on its effective date. A later revision makes the earlier one obsolete (it stays readable).
- **Periodic review** every 2 years: the reviewer chooses "no change" (a recorded review, not a new document) or "revision needed" (opens a new draft).
- **Permissions:** `doc.document.create`, `doc.revision.author`, `doc.revision.check`, `doc.revision.approve`, `doc.revision.review`, `doc.admin`.
- **Other features:** compare two revisions, audit trail per document, import of existing Word SOPs (with a legacy-approval evidence step), external documents such as standards (edition and review), retention rules per document type (how many years), document access rules.
- **Event published:** a revision becoming effective (training listens to it).

## PEO: People: training and competence (ISO 6.2)
**Screens:** My training, Training assessment, question bank (on the document page), trainer verification queue.

**Purpose.** When an SOP revision becomes effective, everyone whose role requires it gets a training task automatically. The trainee takes a short assessment; a trainer then verifies.
- **Assessment:** questions with marks (the demo shape follows the company form: 10 questions × 2 marks, true/false and fill-in-the-blank). The pass mark is a company setting, still an open question (Q-001).
- **Flow:** assigned → trainee attempts (every attempt kept) → passed → **trainer verifies** with a signature → record complete. A trainer cannot verify their own training.
- **Permissions:** `peo.admin` (settings, training matrix), `peo.assessment.author` (question banks), `peo.training.verify`.

## MGT: Management (ISO 4.1.4, 5.3, 5.4, 5.5, 5.6)
**Screens:** Changes, one change, Objectives, Quality policy, Organisation, Communication, Management reviews.

**Change control** (`mgt.change`): `draft` → `assessment` → `implementation` → `closed` (or `rejected` / `cancelled`).
- The initiator describes the change, impacted processes and risk. Each required department **assesses** its impact (signed). QA Head **approves or rejects** (blocked until all assessments are in).
- On approval an **action checklist** is built (documents to revise, training, validation). Actions are completed with evidence. A document-revision action completes itself when that document becomes effective. QA Head **closes** with closure evidence.
- Permissions: `mgt.change.raise`, `.assess`, `.approve`, `mgt.admin`.

**Quality policy:** top management publishes the policy (signed); each person confirms they have read it. Permission `mgt.policy.approve`.

**Objectives:** measurable goals with owner, period, target and amber band; values are recorded per period and shown red/amber/green; alerts after N red periods in a row. Permission `mgt.objective.manage`.

**Organisation:** positions, who reports to whom, a RACI matrix, the Management Representative; the organisation is approved (signed). Permissions `mgt.org.manage`, `mgt.org.approve`.

**Communication log:** internal communication and meeting minutes (5.5.3). Permission `mgt.comm.log`.

**Management review** (`mgt.review`): `planned` → `held` → `closed` (or `cancelled`). The MR plans it, the system **compiles the twelve required inputs (5.6.2 a–l)** from complaints, audits, suppliers, NCR/CAPA, objectives, changes, and earlier actions, then decisions are recorded under the four required outputs (5.6.3 a–d) with owners and dates. The chair approves the minutes (signed). Permissions `mgt.review.prepare`, `mgt.review.approve`.

## SUP: Suppliers and purchasing control (ISO 4.1.5, 7.4)
**Screens:** Suppliers, one supplier.

**Purpose.** The QMS owns the *quality view* of a supplier. **SAP stays the vendor master** (name, address, orders); the supplier record links to SAP by its Business Partner code. No SAP connection is built yet.
- **States:** `pending` → `approved` ↔ `conditional` → `suspended` → `disqualified` / `discontinued` (final). Approval is signed and **gated**: the supplier must have a class, and if that class requires a quality agreement, an *effective* agreement must cover the scope being approved.
- **Contents:** supplier **class** (A/B/C, controls per class), **scope** of supply, **quality agreements** (draft, signed), yearly **evaluations** with weighted scores, and the **Approved Vendor List**.
- **Permissions:** `sup.admin`, `sup.supplier.manage` (Purchase), `sup.supplier.approve` (QA), `sup.evaluate`.
- **Not built yet:** incoming inspection, supplier corrective-action requests (SCAR), purchase-order check (these need the SAP decision).

## QEV: Quality events: NCR, CAPA, audits (ISO 8.2.4, 8.3, 8.5.2, 8.5.3)
**Screens:** NCR & CAPA, one NCR, one CAPA, Internal audits, one audit.

**Nonconformance (NCR)** `qev.nc`: `open` → `evaluated` → `dispositioned` → `closed` (or `cancelled`).
- Raise (stage: incoming, in-process, final, post-delivery) → QA **evaluates** (investigation needed? external party affected? customer notification needed for post-delivery?) → **disposition**: use as is (concession: needs justification and a regulatory confirmation), rework (needs an approved procedure and a re-verification), reject, or return to supplier → **close**. Severity decides who may disposition.
- **Lot hold:** raising an NCR on a registered lot puts the lot on hold; closing lifts it (reject / return-to-supplier also rejects the lot); cancelling lifts it.
- **CAPA link:** certain NCRs require a CAPA before they can close (gate).

**CAPA** `qev.capa`: `investigation` → `plan_review` → `implementation` → `effectiveness` → `closure_review` → `closed`. Owner finds the root cause and submits a plan (gate: root cause and actions present); QA approves; owner implements; after a delay QA verifies **effectiveness** with evidence; QA Head closes.

**Internal audit** `qev.audit`: `planned` → `in_progress` → `reported` → `closed`. The auditor must be qualified and **cannot audit their own work** (auditee check). Findings are graded *observation*, *minor NC* or *major NC*; reporting needs every checklist item answered and a CAPA raised for each minor or major NC, and the audit closes only when those CAPAs are closed.

Permissions: `qev.nc.raise/evaluate/disposition/close`, `qev.capa.raise/work/verify/close`, `qev.audit.manage/perform`, `qev.admin`.

## CUS: Customers: complaints, reports, notices (ISO 8.2.1–8.2.3, 8.3.3)
**Screens:** Complaints, one complaint, Report to an authority, Notices & recall, one notice.

- **Complaint** `cus.complaint`: `open` → `investigated` → `closed` (or `cancelled`). Regulatory Affairs answers the company-set screening questions and records a signed **reportability** decision with its rationale; a reportable complaint leads to a **regulatory report**.
- **Regulatory report** `cus.report`: `draft` → `submitted` → `acknowledged` → `closed`. Deadlines come from the report type and the date the company became aware. The deadline values must come from Regulatory Affairs (Q-017).
- **Advisory notice / recall** `cus.notice`: `draft` → `approved` → `issued` → `closed` (or `cancelled`). A **distribution list** names customers; **Fill from traceability** adds every customer who received the affected lots, taken from production dispatch records. Each recipient's acknowledgement is tracked, and closure needs every recipient answered.
- Permissions: `cus.complaint.log/investigate/close`, `cus.reportability.decide`, `cus.report.submit`, `cus.notice.raise/approve`, `cus.admin`.

## EQP: Equipment and environment (ISO 6.3, 6.4, 7.6)
**Screens:** Equipment register, one instrument, Environment, one excursion, Trend.

- **Equipment** `eqp.equipment`: `in_service` ↔ `out_of_service` → `retired`. Each item has calibration and maintenance intervals; the system schedules reminders. A **calibration** is signed (certificate reference, *as found*, *as left*, next due). If a calibration fails or is overdue, **QA signs an impact assessment** of the products measured since the last good calibration. `equipmentStatus` tells other modules whether an item is *usable today*.
- **Environment:** areas (for example the ISO 7 cleanroom) with parameters and limits; readings are entered per area; a reading out of limit opens an **excursion** that QA Head dispositions (signed). Entry checks can be tested against open excursions; trend shows readings over time.
- Permissions: `eqp.admin`, `eqp.equipment.manage`, `eqp.calibrate`, `eqp.maintain`, `eqp.impact.assess`, `eqp.monitor`, `eqp.excursion.disposition`.

## VAL: Validation (ISO 4.1.6, 7.5.6, 7.5.7)
**Screens:** Validation register, one item.

- **Item kinds:** special process, sterile barrier system, sterilization process, software.
- **States:** `not_validated` → `validated` (QA signs, **gated**) ↔ `revalidation_required` → `retired`.
- **Stages:** processes need IQ, OQ and PQ records (signed, each with protocol and report references, result); software needs a risk assessment and a software test. **The gate refuses approval until every required stage has a passing record in the current cycle.**
- **Revalidation:** after an interval (reminders go to the owner) or after a change (a new software version triggers it automatically).
- `validationStatus` is what Production asks before allowing a step that depends on a validated process.
- Permissions: `val.admin`, `val.manage`, `val.execute`, `val.approve`.

## OPS: Production and traceability (ISO 7.5.1, 7.5.8, 7.5.9, 8.2.6)
**Screens:** Production, one batch.

- **Product and route:** a product has a versioned **route** (ordered steps, each with parameters and acceptance ranges, equipment required, optional validated process). The demo route is a pouch with a sealing step and a seal-strength check, with limits marked (demo).
- **Batch** `ops.batch`: `in_progress` → `completed` → `released` / `rejected` (or `cancelled`).
  - **Open** a batch: it gets a lot number and the lot starts in **quarantine**.
  - **Record steps** in order, each signed. A step is **refused** if the named equipment is not registered or not usable today (EQP), or if the step's process is not validated (VAL). These checks are composed in the app.
  - A value outside its acceptance range is saved as a **deviation** and QA is told. QA **resolves** each deviation with a decision and an NCR number.
  - **Materials** (supplier lot numbers) are recorded for traceability.
  - **Complete** with produced and rejected quantities. **QA releases or rejects** with a signature; release is blocked while a deviation is open or the lot is on hold.
  - **Dispatch**: only released lots; never more than were produced; the consignee list is what a recall needs.
- Permissions: `ops.admin`, `ops.batch.open`, `ops.batch.record`, `ops.deviation.resolve`, `ops.release`, `ops.dispatch`.
- **Not built:** labelling and UDI (Q-019, Q-026).

## DDV: Design control (ISO 7.3)
**Screens:** Design, one design project. **Optional per company** because it is an open question whether 7.3 is in scope (Q-009).

- **Project** `ddv.project`: `planning` → `development` → `completed` (or `cancelled`).
- **Plan** (stages, review points, responsibilities, resources) approved with a signature before development starts.
- **Inputs** (requirements) and **outputs** (specifications that satisfy them) are approved by signature and then frozen; a change **supersedes** them with a reason (the function exists, no screen yet).
- **Reviews** at each plan stage, **verification** per input (with the sample-size rationale), **validation** (with the representative-product rationale), **transfer** items: all signed, none editable.
- **Design changes** are proposed and approved or rejected (signed); approval publishes an event for change control.
- **Completion gate:** every approved input has an approved output and a passing verification; validation passed; every review point has a "proceed" review; transfer items passed; no open change. The refusal lists what is missing.
- Permissions: `ddv.admin`, `ddv.manage`, `ddv.review`, `ddv.approve`.
- **Not built:** the risk management file (ISO 14971).

## Not built yet (and why)
| Item | Waiting for |
|---|---|
| SAP connection (vendor master, items, PO, goods receipt) | Head of Quality / IT decision on how SAP is reached (Q-002, Q-046) |
| Incoming inspection, SCAR, PO monitor | The SAP decision |
| Risk management file (ISO 14971) | The company's risk SOP and Q-009 |
| Labelling, UDI | Q-019, Q-026 |
| Post-market surveillance | Q-018 |
