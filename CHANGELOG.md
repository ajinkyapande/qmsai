# Changelog

## Unreleased

### Errors beside the field with values kept; Users page: grouped roles, select all, delete user (branch app/form-memory)
- Every form remembers what was typed when it is submitted and puts it back if the server refuses; the problem is shown under
  the field it is about (the address carries the field names), or just above the form's button, in plain friendly sentences.
  Common "please give…" messages now name their fields (for example the supplier class rationale). Create-user keeps its values too.
- Users page: roles grouped by area with "select all / clear all" (whole list and per area), permissions on hover; "Delete this user"
  for a user who never did anything (KER-REQ-104, AUTH-REQ-014: kernel service `deleteUnusedUser` with migration 0012; users with
  history are refused and should be disabled; their sign-in goes too). Tests: kernel and auth packages at 100%; browser tests
  form-memory (6) and users-admin (7).

### Admin creates users with a temporary password (branch feature/admin-temp-password; AUTH-REQ-010..013)
- Users page: "Create a user" (name, e-mail, optional temporary password, roles). The temporary password (typed, or
  generated) is shown once to the administrator; no e-mail needed. A user with a temporary password is sent to "Set your
  password" from every page and action until they choose their own (at least 12 characters, different from the temporary
  one); afterwards normal. "Issue new temporary password" for locked-out users; the list shows who still must choose.
  E-mail invitations remain under "Invite by e-mail instead". Browser tests: temporary-password.spec (12) and full-fields.spec
  (15: every field of the main create forms is filled and its value checked on the saved record).

### Design control — DDV part 1 (branch plugin/ddv-1; DDV-REQ-001..012)
- New plugin `@qms/ddv` (ISO 13485 7.3), enabled per tenant because Q-009 (is 7.3 in scope?) is open. Design projects with
  a plan (stages, review points), signed plan approval, inputs and outputs (approved with e-signature, superseded with a
  reason), signed reviews, verification per input (with sample-size rationale), validation (with representative-product
  rationale), design transfer, design changes (publishes `ddv.change.approved`), a mandatory completion gate over the
  whole design file, traceability matrix and history. The risk management file is a later part.
- Menu "✎ Design": register and create form; project page = the design file (plan, inputs and outputs with approve,
  traceability, reviews, verification, validation, transfer, design changes, completion). Demo roles: author = project
  manager, checker = reviewer, approver = approves; numbering RGI-DP. Smoke 237 checks.

### Smoke test no longer depends on a demo user's name (branch tooling/smoke-names)
- The smoke test reads the author's current display name from the profile page instead of assuming "Asha Author",
  so renaming a demo user (now possible) cannot break the live check.
### Lot hold from a nonconformance — QEV part 3 (branches plugin/qev-3, app/lot-links; QEV-REQ-016)
- Raising an NCR for a registered lot puts the lot on hold; closing lifts the hold (reject / return to supplier also
  reject the lot), cancelling lifts it; the NCR shows the lot's status and hold.
- App: the NCR page shows the lot's status and hold; a draft recall notice has "Fill from traceability" (customers that
  received its lots, from production dispatches); a complaint links to the production batch of its lot. Smoke 224.

### Production and traceability — OPS part 1 (branches plugin/ops-1, app/production; OPS-REQ-001..009)
- New plugin `@qms/ops`: products with versioned routes (steps, parameters with acceptance ranges, equipment,
  validated process); batches numbered as lots (kernel lot in quarantine); steps recorded in sequence and signed by the
  operator, refused when an app-supplied check fails (equipment calibration, process validation); out-of-range values
  become deviations for QA with an NCR number; completion with produced / rejected quantities; signed QA release gated
  on resolved deviations and no lot hold, setting the kernel lot status with the releaser's signature; device history
  record; material lots, dispatches of usable lots only, forward trace and consignees for recalls.
- Menu "▣ Production": batches, lots (kernel status and holds), open form; batch page = device history record with
  step entry built from the route, deviations, materials, completion, signed QA release / reject, dispatches and
  consignees. Step checks composed in the app (lib/step-checks.ts): named equipment must be registered and usable
  (EQP), a step's validated process must be validated (VAL). Demo: pouch product with sealing and seal-strength
  steps (limits marked demo); author = production, approver = QA release; RGI-LOT numbering. Smoke 220 checks.

### Lot status service — kernel (branch kernel/lot-status; KER-REQ-210..213)
- One lot status model for all modules: lots start in quarantine; holds from any source with reference and reason;
  release refused while on hold; append-only status history with the acting user and signature; `lotUsable` for
  release, issue and dispatch interlocks; events `kernel.lot.hold_placed`, `kernel.lot.status_changed`.

### Validation — VAL part 1 (branches plugin/val-1, app/validation; VAL-REQ-001..008)
- New plugin `@qms/val`: register of validated items (special processes, sterile barrier systems, sterilization
  processes, software with version, supplier, intended use and risk class); signed IQ / OQ / PQ (processes) or risk
  assessment / software test (software) stage records per validation cycle; QA approval gated on passing required
  stages; revalidation by interval with reminders or on change (software version change triggers it); status per
  date for other modules; flagged register and history. Q-012 / Q-014 scope is tenant data.
- Menu "✔ Validation": register with kind filter and flags, register form; item page (details, signed stage records,
  QA approval, revalidation, software version change, retire, history). Demo: reviewer = validation / engineering,
  approver = QA; RGI-VP numbering; reminders 30/15/0; nothing registered (Q-012 / Q-014). Smoke 208 checks locally.

### Environment monitoring — EQP part 2 (branches plugin/eqp-2, app/environment; EQP-REQ-010..015)
- Monitored areas (classification, entry checklist) and parameters with optional alert / action limits (Q-029);
  append-only readings rated against the limits, corrections as new readings with a reason; excursions opened
  automatically with notice to the QA Head (action level also publishes `eqp.excursion.action`); signed excursion
  disposition with batches affected by time window and NCR number; gowning / health entry checks; parameter trends.
- Menu "❄ Environment": areas with limits and latest readings, reading form, entry check, excursion log; excursion
  page with the signed disposition; trend page per parameter. Demo: "Cleanroom 1 — reels and pouches" (ISO 7) with
  temperature, humidity, differential pressure and particle limits marked demo (Q-029); reviewer = monitoring team,
  approver = disposition. Smoke 201 checks locally.

### Equipment and calibration — EQP part 1 (branches plugin/eqp-1, app/equipment; EQP-REQ-001..008)
- New plugin `@qms/eqp`: equipment register (process, measuring instrument, utility, facility; range / accuracy /
  traceability for instruments); calibration and maintenance intervals with due dates and reminders; signed calibration
  records where an as-found out-of-tolerance result takes the equipment out of service and opens an impact assessment;
  QA's signed assessment of the validity of previous results (7.6); preventive maintenance and breakdown log;
  equipment status workflow (out of service, signed and gated return to service, retire); `equipmentStatus` for other
  modules; colour-flagged register and history.
### User guide for Phase 2 (branch docs/guide-phase2)
- The PDF user guide (49 pages) now covers the profile and every Phase 2 module (change control, policy and
  objectives, organisation and communication, suppliers, NCR, CAPA, internal audits, complaints and regulatory
  reporting, advisory notices, management review) with screenshots from the real app, plus a role table per module.
- `guide:screens2` captures the Phase 2 screens read-only after the smoke test has created records; the original
  walk-through was updated for document access control (the periodic-review draft is shown from the author's side).

### User profile (branches kernel/profile, app/profile; KER-REQ-103)
- Kernel `setDisplayName`: users rename themselves, administrators rename anyone; audited with before / after.
- "My profile" page (from the name in the sidebar): change display name, change password (current password required,
  other sessions signed out; it is also the e-signature password), list of own roles and permissions. Smoke 187 checks.
- Menu "⚙ Equipment": register with status counts and colour flags, register form; equipment page (schedule,
  calibrations, maintenance and breakdowns, impact assessment, status changes, history). Demo: reviewer =
  engineering / maintenance, checker = QC / metrology, approver = QA impact assessment; RGI-EQ numbering; reminders
  30/15/0 (brief M-09); no equipment seeded. Smoke checks a calibration found out of tolerance through to return.

### Management review — MGT part 4 (branches plugin/mgt-4, app/management-review; MGT-REQ-030..035)
- Numbered reviews chaired by top management; review pack with one section per ISO 5.6.2 input (a–l) compiled from
  input providers (MGT's own: objectives, previous review actions, changes; the app registers the others) plus notes;
  decisions tagged 5.6.3 a–d with actions (owner, due date, reminder, evidence); the chair signs the minutes only with
  a complete pack and a decision; pack and minutes then frozen; closure when all actions are done; optional interval
  for the next review (Q-025).
- Menu "◈ Management review": register and planning form; review page with the pack a–l ("Compile from all
  modules": complaints, regulatory reports, audits, supplier performance, NCRs, corrective / preventive CAPAs,
  objectives, changes, previous actions), notes, decisions a–d with actions, signed minutes, closure. Input providers
  live in the app (lib/review-inputs.ts). Demo: controller = Management Representative, approver = chair; RGI-MRM
  numbering; no interval (Q-025). Smoke 180 checks locally.

### Advisory notices and recall — CUS part 2 (branches plugin/cus-2, app/notices; CUS-REQ-010..014)
- Numbered advisory notice / recall / field safety notice / mock recall, usable at any time without other modules;
  distribution list while draft; signed approval (permission per tenant, Q-022) and signed issue; per-recipient
  acknowledgement or justification; authority notifications (append-only); signed closure with an effectiveness
  summary once every recipient is answered; register with acknowledgement progress.
- Menu "⚑ Notices & recall": register with acknowledgement progress and raise form; notice page (distribution
  list, approval, issue, authority notifications, acknowledgements, closure, cancel, history). Demo for Q-022: QA
  (checker) raises and follows up, QA Head (approver) approves, issues and closes; RGI-AN numbering. Smoke 171
  checks locally (notices created locally only).

### Complaints and regulatory reporting — CUS part 1 (branches plugin/cus-1, app/complaints; CUS-REQ-001..007)
- New plugin `@qms/cus`: numbered complaints (channel, customer, product, lot, awareness date); signed investigation
  (justification when not investigated, root cause, external party informed, CAPA reference); signed reportability
  decision from tenant screening questions, creating regulatory reports per jurisdiction with deadlines counted from
  awareness (tenant report types, Q-017); report workflow draft → submitted (signed, authority reference, proof) →
  acknowledged → closed with FSCA and overdue flags; customer response; gated signed closure; registers and tasks.
- Menu "☎ Complaints": tasks, report and complaint registers (overdue flags), log form; complaint page
  (investigation, reportability decision creating reports, customer response, closure, cancel, history); report page
  (submission with proof, acknowledgement, FSCA, closure). Dashboard card. Demo: RGI-CMP / RGI-VIG numbering,
  screening questions and report types marked "(demo)" (Q-017); author = customer service, checker = QA, approver =
  regulatory affairs. Smoke 161 checks locally (records created locally only).

### Internal audit — QEV part 2 (branches plugin/qev-2, app/internal-audit; QEV-REQ-010..015)
- Audit programme (numbered, planned / for cause, scope, clauses, planned date, auditor, auditees); the auditor must
  be qualified (`qev.audit.perform`) and never an auditee, and signs an independence declaration to start.
  Checklist with evidence, findings (observation / minor NC / major NC), signed report that raises a CAPA per NC and
  tells the auditees, QA Head closure only after those CAPAs are closed; programme view per year with overdue flags.
- Menu "☑ Internal audits": programme per year with planning form; audit page (independence declaration, checklist
  with evidence, findings, report raising CAPAs, closure, cancel, history). Demo: RGI-IA numbering, reviewer =
  qualified auditor, approver (QA Head) plans and closes. Smoke 151 checks locally (audits created locally only).

### Nonconformance and CAPA — QEV part 1 (branches plugin/qev-1, app/quality-events; QEV-REQ-001..009)
- New plugin `@qms/qev`: numbered NCRs (stage, product/lot, severity) with signed evaluation (investigation
  justification, external party, post-delivery customer-notification and field-action assessment), signed disposition
  by the severity's approver (concession with justification and regulatory confirmation; rework with approved
  procedure and re-verification), gated signed closure (mandatory CAPA, passed rework).
- Numbered CAPAs (corrective/preventive, from NCR or other source) on a versioned workflow: RCA and actions before
  plan review, signed plan approval, actions with reminders and evidence, effectiveness check not before its date,
  "not effective" re-opens, QA Head signs closure; registers, task lists and history. Severity classes and the
  effectiveness delay (Q-023) are tenant settings without defaults.
- Menu "⚠ NCR & CAPA": quality tasks, NCR and CAPA registers (overdue flags), raise forms; NCR page (evaluate,
  disposition, rework re-verification, raise CAPA, close, cancel, history); CAPA page (root cause, actions, plan
  review, implementation, effectiveness check, closure, cancel, history). Dashboard card for quality tasks. Demo:
  RGI-NCR / RGI-CAPA numbering, Minor/Major/Critical severities (Critical by the QA Head; CAPA for Major and
  Critical), no fixed effectiveness delay; checker = QA, approver = QA Head, author/reviewer own CAPAs, everyone
  may raise an NCR. Smoke 142 checks locally (records created locally only).

### Supplier quality — SUP part 1 (branches plugin/sup-1, app/suppliers; SUP-REQ-001..008)
- New plugin `@qms/sup`: supplier classes with their controls and approval scopes (incl. outsourced processes);
  supplier register linked to SAP by Business Partner code; approval per supplier × scope on a versioned, signed
  workflow (pending, approved, conditional, suspended, disqualified, discontinued) with a gate for class and required
  quality agreement; quality agreements (effective, reviewed, terminated; review reminders); weighted, signed
  evaluations with optional thresholds and next-evaluation reminders; Approved Vendor List and `approvalFor`.
  Open HoQ items (Q-004, Q-005, Q-013, Q-037) are tenant settings without defaults.
- Menu "⛟ Suppliers": Approved Vendor List, supplier register, supplier page (approval per scope with signed status
  changes, quality agreements, evaluations, details, history). Refusals say why (e.g. no effective agreement).
  Demo: classes A/B/C, RGI's five SCM-007-F01 criteria with weights 70/10/5/10/5, scopes incl. the outsourced
  processes of the QM; author = SCM, approver = QA approval, checker = evaluator. Smoke 121 checks locally.

### Roles, responsibilities and communication — MGT part 3 (branches plugin/mgt-3, app/organisation; MGT-REQ-020..024)
- Positions with reporting lines, holders and the system roles they need (holders lacking a role are flagged; access
  itself stays in the kernel RBAC); processes and RACI matrix; signed, numbered organisation approvals (org change or
  annual review); signed Management Representative appointments with history; append-only communication / meeting
  minutes log with corrections as new entries.
- Menu "⌘ Organisation" (org chart tree with role warnings, RACI matrix, signed approval, MR appointment, edit forms)
  and "✉ Communication" (log, new entry, correction). Demo roles: admin = HR/Admin, approver = QA Head (org approval),
  controller keeps the log. Smoke 111 checks locally (data created locally only).

### Quality policy and objectives — MGT part 2 (branches plugin/mgt-2, app/policy-objectives; MGT-REQ-010..015)
- Quality policy published as signed, numbered versions; every active user is asked to confirm "read and understood";
  confirmed / pending list for the current version.
- Measurable quality objectives (KPI, unit, direction, target, owner, period, timeline); values recorded per period by
  the owner, corrections with a reason (append-only); green/red against target, optional amber band and optional
  escalation after N red periods (tenant settings, off by default; Q-035); dashboard with trend.
- Menu "◔ Objectives" (dashboard, objective page with values and corrections, rating rules) and "❖ Quality policy"
  (current text, confirm, confirmations list, signed publication). Dashboard reminds users to confirm a new policy.
  Demo roles: approver = top management, controller = Management Representative; no policy text is seeded (the
  wording belongs to top management). Smoke 99 checks locally (publishing and objective values run locally only).

### Controlled form templates (branches plugin/doc-15, app/form-schema; DOC-REQ-071)
- A form revision carries its field schema (text, textarea, number, date, yes/no, choice). It is signed with the
  revision, frozen on approval and copied into the next revision. DOC implements the kernel port
  ControlledTemplateProvider: only the effective revision's schema is used for new form records.
- Form documents show a "Form fields" card; authors edit the fields of a draft (one line per field). Smoke 89 checks.

### Change control screens (branch app/change-control; MGT-REQ-002..008)
- Menu "⇄ Changes": change register, "My change tasks" and "Raise a change". The change page shows workflow progress,
  signed impact assessments per function, QA disposition, the action checklist (complete with evidence, cancel, add),
  closure with evidence, and the audit trail. Dashboard card "Change control" lists the user's change tasks.
- Demo setup (seed and live upgrade): numbering RGI-CC-NNN, functions QA (checker) and Production (reviewer), QA Head
  (approver), initiator (author), the six change types of QM p46 with demo action templates.
- Smoke test 86 checks (raise → submit → assessments → approve → actions → close, with gate and signature refusals).

### Change control — MGT plugin part 1 (branch plugin/mgt-1; MGT-REQ-001..008)
- New plugin `@qms/mgt`: tenant-configured assessing functions and change types (with action templates); change
  requests numbered per tenant; versioned workflow draft → assessment → implementation → closed / rejected / cancelled
  with e-signatures; one signed impact assessment per required function (QMS, device/regulatory, authority
  notification), gated before QA disposition; action checklist generated on approval, with owners, due dates and
  reminders; document actions completed by DOC's `doc.revision.effective` event; signed closure with evidence, gated on
  all actions finished; closed records locked at database level. No app screens yet.

### Audit trail view and QMS scope (branches plugin/doc-14, app/audit-scope; DOC-REQ-072, 093)
- "☰ Audit trail" on each document (document controllers): every event of the document, its revisions, workflow,
  signatures and files; CSV export.
- Administration → QMS scope: signed, versioned scope statement, regulatory roles and clause applicability with
  justification (exclusions only in clauses 6-8), linked to the Quality Manual. Not filled in the demo (HoQ decision).
- Smoke test 70 checks.


### Importing existing documents (branches kernel/workflow-start-at, plugin/doc-13, app/import; KER-REQ-162, DOC-REQ-016, 096, 097)
- "Import from Word" on a draft fills its sections from a company-template .docx for the author to check.
- Administration → Import: check a legacy SOP (dates, duplicates, history vs header, annexures, sections, signed copy),
  then import it with its history as migrated revisions and the current revision effective by a signed record; each
  issue accepted with a reason. Verified locally on all nine company SOP files (not in the repository).
- Smoke test 67 checks.


### Retention (branches plugin/doc-12, app/retention; DOC-REQ-080, 081)
- Administration → Retention: signed, versioned rules per document type; keep-until date per old revision; revisions
  are never deleted; disposal after the period only with a signed record. No default periods (Q-008, Q-028).
- Smoke test 64 checks.


### File-based documents, external standards, form numbers (branches plugin/doc-11, app/files-forms; DOC-REQ-003, 013, 070)
- Upload the PDF of a file-based draft (Quality Manual, drawings, scans); signatures bind to its hash; it becomes the
  approved copy.
- Documents → External documents register: ISO/EN standards with owner, edition and periodic checks for newer editions.
- Forms are created under a parent document and numbered <parent>-Fnn; the revision suffix is computed.
- Smoke test 62 checks.


### Search and revision comparison (branches plugin/doc-10, app/search-compare; DOC-REQ-025, 091)
- Documents page: full-text search over effective documents with highlighted matches.
- "⇄ Compare with Rev NN" on a document: section-by-section comparison with line diff. Smoke test 59 checks.


### Distribution and read acknowledgement (branches plugin/doc-9, app/distribution; DOC-REQ-051, 052)
- Distribution card on each document: roles and named people notified when a revision becomes effective; read-and-
  understood confirmation per tenant setting (demo: unless training is required, Q-059); who confirmed when.
- Notifications page lists revisions waiting for your confirmation. Smoke test 57 checks.


### Document access (branches plugin/doc-8, app/access; DOC-REQ-050, 092, 095)
- Superseded / obsolete / withdrawn revisions open only with `doc.revision.view_superseded` and show a "no longer
  current" warning; drafts only for people in the approval workflow; PDFs follow the same rules.
- Administration → Document access: limit a role to document types and departments (e.g. SOP/QA).
- Document controllers reassign a document's owner (with reason); the open periodic review follows.
- Pre-commit hook: `QMS_SKIP_GUIDE=1` skips the user guide rebuild. Smoke test 55 checks.


### SOP PDF in the company layout (branches kernel/files-generated, adapter/storage, plugin/doc-7, app/pdf)
- "⇩ PDF" on every structured document: header block, numbered sections, revision history, Prepared / Checked /
  Approved table from the e-signatures, footer with form number and confidentiality note (DOC-REQ-060).
- The approved PDF is rendered once at approval and stored in Supabase Storage (private bucket, Mumbai) with its
  SHA-256; every copy is hash-checked, stamped "Uncontrolled when printed" with time and user, and watermarked
  SUPERSEDED / OBSOLETE (DOC-REQ-054, 061, 062; KER-REQ-184; STORAGE-REQ-001..003).
- Smoke test 51 checks; user guide section "The approved PDF" with the rendered first page.


### E-mail, notification bell and user administration (branches kernel/notify-read … app/notify-admin)
- E-mail through Resend (`@qms/email`): approval requests and decisions (DOC-REQ-100), training (PEO-REQ-041),
  reminders/escalations; mails carry only a title and a link. Without an API key, mails are printed.
- Notification bell with unread badge on every page; Notifications page (needs your attention + all notifications,
  mark read); opening a notification marks it read (KER-REQ-179).
- Administration → Users: invite employees with roles by e-mail, re-send invitations, change roles with a reason,
  disable/enable users; demo administrator Adi Admin (AUTH-REQ-006..009).
- Forgot-password and choose-password pages; passwords need 12 characters.
- Smoke test 47 checks; user guide chapters 3 (notifications) and 11 (administration) with 5 new screenshots.


### Training in the app (branch app/peo)
- **Training** page (my training, verification queue), assessment page (no answer keys shown, e-signature), Training
  card on documents (who is trained, question bank editor, copy from previous revision), dashboard training tasks.
- Events are delivered right after each action and by the daily job, which also assigns missing training.
- Demo: trainer user Tara Trainer; everyone trained on every SOP; demo rules (pass mark 80%, 3 attempts, 14 days)
  pending Q-001/Q-040. Smoke test 35 checks. User guide chapter 7 "Training" with 6 new screenshots.

### PEO plugin: training & competence (branch plugin/peo-1, PEO-REQ-001..050)
- Per-tenant training rules with no built-in defaults (pass mark Q-001, assign on approval or effectivity Q-040,
  attempts, due days, reminders) and a training matrix (document type + department -> roles).
- Assignments from DOC events (one per person per revision, due item with reminders), reconcile job, cancellation on
  superseded/obsolete; question banks (true/false + fill-in, keys hidden from trainees, no duplicates, copy from the
  previous revision, locked after the first attempt); signed auto-graded attempts (permanent); "read and understood"
  for revisions without a bank; trainer verification (never self); gate check on doc.revision.make_effective
  (QM p47, per tenant); TrainingStatusProvider port; lists.
- DOC publishes doc.revision.approved (DOC-REQ-099, branch plugin/doc-5).


### Periodic review UI, daily job, PDF user guide (branch app/review-and-guide)
- Document page: **Periodic review** card (no change / revision required, e-signature "Reviewed"); dashboard shows
  review tasks and a **Notifications** inbox; demo user Ravi Reviewer (permission `doc.revision.review`).
- `GET /api/cron/daily` (Vercel Cron, `CRON_SECRET`): activates approved revisions on their effective date and sends
  due-item reminders/escalations.
- PDF user guide `docs/user-guide/QMS-User-Guide.pdf` with real screenshots of every workflow step (generated by
  `guide:screens` in headless Chrome, `guide:pdf` from Markdown); rebuilt by `.githooks/pre-commit` on each commit
  that changes the app, packages or guide. Replaces `docs/user-guide/document-control.md`.
- UI fixes found by the screenshots: stepper showed stray list numbers; phone header pushed the account buttons
  off-screen (now two rows); Next.js dev badge hidden.
- Smoke test: 26 checks (periodic review added).


### Added
- Monorepo scaffold: pnpm workspaces + Turborepo, TypeScript 6.0 (strict), Vitest with a 100% coverage gate,
  ESLint with import-boundary enforcement (kernel ↛ plugins, plugin ↛ plugin), all versions pinned.
- Kernel foundation (KER-REQ-001…032): migration runner with checksums; DB roles; tenant registry;
  `withTenant` (transaction-scoped tenant context); forced Row-Level Security helper and schema guard;
  append-only, gap-free, SHA-256 hash-chained audit trail with chain verification.
- Kernel slice 2 (KER-REQ-100…145): per-tenant users, roles and permissions with audited role changes;
  gap-free per-tenant numbering schemes; transactional event outbox with an at-most-once dispatcher, retries and
  dead-letter; gate registry with per-tenant absent-provider modes, fail-closed errors and recorded evaluations;
  electronic signatures (re-verified credentials via a `CredentialVerifier` port, content-hash binding, permanent).
- Kernel slice 3 (KER-REQ-150…161): workflow engine. Definitions are validated, versioned, immutable data; instances are
  pinned to their version; transitions check state, permission, segregation of duties, reason, gates and e-signature,
  then change state, append a permanent history step, audit and publish events in one transaction; refusals are
  audited and change nothing; concurrent transitions are serialised with optimistic version checks.
- Kernel slice 4 (KER-REQ-170…194): due items with reminders (once per offset), overdue notices and escalation;
  in-app inbox and a `Notifier` port that sends title + link only, with retries; workflow states can carry due dates;
  file store port with tenant-prefixed paths, size/type limits, 5-minute signed URLs, confirmed uploads (SHA-256) and
  audited downloads; form engine with schema and data validation, records tied to controlled template versions,
  corrections as new versions, and masking of health-classified fields.
- Kernel slice 5 (KER-REQ-200…202): validated plugin manifests with namespace rules and installed-set checks; `KERNEL_MIGRATIONS_DIR` export for plugin test setups.
- DOC plugin part 1 (`packages/plugins/doc`): manifest; document types and versioned templates (tenant configuration);
  document numbering from per-tenant schemes; structured SOP sections with explicit "Not applicable", stable step numbers,
  optimistic locking and draft-only editing (also enforced in the database); links with withdrawn-target warnings;
  Prepared -> Checked -> Approved for issue on the kernel workflow with segregation of duties and signatures bound to the
  revision content; effective dates, training gate, superseding, withdrawal, generated revision history, revision-due
  dates, retraining flag; events doc.revision.effective / superseded / obsoleted.
- Auth adapter (`packages/adapters/auth`, AUTH-REQ-001…003): Better Auth e-mail/password with tables in our own `auth`
  schema, `CredentialVerifier` re-checking the password at signing, session e-mail mapped to the active tenant user.
- Local prototype app (`apps/web`): Next.js 16 sign-in, master list, SOP section editing, Submit/Check/Approve/Return/
  Withdraw with password e-signatures, signatures and history; demo seed and an end-to-end smoke test. Bound to localhost.
- Kernel and DOC report their migration folders with path.resolve (bundlers tried to bundle `new URL(..., import.meta.url)`).
- UI refresh of the prototype: original design system with light/dark themes (follows the OS, manual Auto/Light/Dark
  toggle), sidebar shell that becomes a top bar on phones, tables that turn into cards, task-first dashboard (My tasks,
  KPI tiles), approval stepper with signer names, section cards, action cards and timelines; redesigned sign-in.
- DOC: `listMyTasks` and `documentStats` (DOC-REQ-098, DOC-REQ-044).
- API reference for every export (`docs/api/kernel.md`, `doc.md`, `auth.md`, `http.md`) with tests that fail on an
  undocumented export (KER-REQ-004); user guide `docs/user-guide/document-control.md`.
- Planning documents: module consolidation, architecture, plugin contract, ADR-0001…0010, DOC requirements and plan.
