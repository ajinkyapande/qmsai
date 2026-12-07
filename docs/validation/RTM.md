# Requirements Traceability Matrix

**Generated** by `pnpm rtm` from `docs/requirements/*.md` and the `@req(…)` tags in package tests. Do not edit by hand.
A requirement is *tested* when at least one test carries its tag; the tests pass when `pnpm verify` is green.

Requirements: 273 · tested: 269 · not yet built: 4 (of which must-have: DOC-REQ-023)

| Requirement | ISO / source | Priority | Test file(s) | Status |
|---|---|---|---|---|
| AUTH-REQ-001 Users sign up and sign in with e-mail and password through Better Auth. | ADR-0002; 4.2.5 (security) |  | packages/adapters/auth/test/auth.test.ts | Tested |
| AUTH-REQ-002 The kernel's CredentialVerifier port is implemented by re-checking the signed-in user's password against the s | KER-REQ-140; ARCHITECTURE §7.2 |  | packages/adapters/auth/test/auth.test.ts | Tested |
| AUTH-REQ-004 Public sign-up can be switched off; | 5.5.1; ARCHITECTURE §11 |  | packages/adapters/auth/test/auth.test.ts | Tested |
| AUTH-REQ-005 The adapter also works behind transaction-mode connection poolers, where the qms_auth schema is set on the dat | ARCHITECTURE §5.1 (poolers) |  | packages/adapters/auth/test/auth.test.ts | Tested |
| AUTH-REQ-003 A signed-in identity is mapped to the tenant's user by e-mail (ignoring case). | 5.5.1; KER-REQ-100, 101 |  | packages/adapters/auth/test/auth.test.ts | Tested |
| AUTH-REQ-006 An administrator (permission kernel.user.admin) invites an employee by e-mail with name and roles: the tenant  | 5.5.1, 6.2; user request 2026-12-01 |  | packages/adapters/auth/test/users.test.ts | Tested |
| AUTH-REQ-007 Users who forgot their password request a reset link by e-mail (valid 1 hour, usable once); | ARCHITECTURE §11 |  | packages/adapters/auth/test/users.test.ts | Tested |
| AUTH-REQ-008 The administrator sees all users with their roles and status and changes roles with a reason (audited); | 5.5.1; 4.2.5 |  | packages/adapters/auth/test/users.test.ts | Tested |
| AUTH-REQ-009 The administrator disables a user (e.g. | 5.5.1; ARCHITECTURE §11 |  | packages/adapters/auth/test/users.test.ts | Tested |
| AUTH-REQ-010 An administrator creates a user with name, e-mail, roles and a **temporary password**: typed by the administra | 5.5.1; 4.2.5 |  | packages/adapters/auth/test/temporary-password.test.ts | Tested |
| AUTH-REQ-011 A user created with a temporary password (or given a new one) **must choose their own password at first sign-i | 4.2.5; ARCHITECTURE §11 |  | packages/adapters/auth/test/temporary-password.test.ts | Tested |
| AUTH-REQ-012 An administrator can issue a new temporary password to an existing user (for example one who is locked out): t | 5.5.1; 4.2.5 |  | packages/adapters/auth/test/temporary-password.test.ts | Tested |
| AUTH-REQ-013 The user list shows which users still have to choose their own password | 5.5.1 |  | — | Not yet built |
| AUTH-REQ-014 An administrator can delete a user who never did anything (KER-REQ-104), together with their sign-in record, s | 5.5.1; 4.2.5 |  | packages/adapters/auth/test/delete-user.test.ts | Tested |
| CUS-REQ-001 A CUS admin sets the numbering schemes for complaints and regulatory reports, the reportability screening ques | 8.2.3; brief M-21; Q-017 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-002 Customer service (cus.complaint.log) logs a numbered complaint: channel, customer, product, lot/batch, descrip | 8.2.2; brief M-20 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-003 QA (cus.complaint.investigate) records the investigation, signed: whether investigated (justification if not), | 8.2.2 a–f; D1 8.2.2; brief M-20 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-004 Regulatory affairs (cus.reportability.decide) answers the screening questions and records a signed reportabili | 8.2.3; brief M-20, M-21 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-005 Regulatory reports run on a versioned workflow: draft → submitted (signed, submission date, authority referenc | 8.2.3; brief M-21 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-006 QA (cus.complaint.close) closes the complaint with a signature only when it was investigated (or justified), t | 8.2.2, 8.2.3; brief M-20 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-007 Complaint and report registers (by product, status, overdue), "my customer tasks", history per record, tenant  | 8.2.2, 8.4; brief M-20 | M | packages/plugins/cus/test/cus.test.ts | Tested |
| CUS-REQ-010 Holders of cus.notice.raise raise a numbered notice at any time: type (advisory notice, recall, field safety n | 8.3.3, 7.2.3 d; D1 §3.7 | M | packages/plugins/cus/test/notices.test.ts | Tested |
| CUS-REQ-011 The distribution list (customer, contact, quantity supplied) is kept on the notice while it is a draft; | 8.3.3; D1 §3.7 | M | packages/plugins/cus/test/notices.test.ts | Tested |
| CUS-REQ-012 The notice is approved with an e-signature by a holder of cus.notice.approve (Q-022) and then issued with an e | 8.3.3, 4.2.5 | M | packages/plugins/cus/test/notices.test.ts | Tested |
| CUS-REQ-013 After issue each recipient's acknowledgement (date and response) or a justification why none can be obtained i | 8.3.3, 8.2.3, 7.2.3 d; D1 §3.7 | M | packages/plugins/cus/test/notices.test.ts | Tested |
| CUS-REQ-014 The notice is closed with an effectiveness summary and an e-signature only when every recipient is acknowledge | 8.3.3; D1 §3.7 | M | packages/plugins/cus/test/notices.test.ts | Tested |
| DDV-REQ-001 A DDV admin sets the numbering scheme for design projects. | 7.3.1 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-002 A design project is created for a product or family: name, intended use, project manager, and the design plan: | 7.3.2; brief M-13 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-003 Design inputs are recorded with a type (functional or performance, regulatory, standard, risk output, earlier  | 7.3.3 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-004 Design outputs are recorded with description, document reference, acceptance criteria and the inputs they cove | 7.3.4 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-005 A design review records the plan stage, participants (active users), findings and a decision (proceed or actio | 7.3.5 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-006 Verification is recorded per approved input: method, acceptance criteria, rationale for the sample size, proto | 7.3.6 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-007 Validation is recorded with the representative product, the rationale for choosing it, optional clinical or pe | 7.3.7 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-008 Design transfer items are recorded with result and notes, signed. | 7.3.8 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-009 A design change is proposed with description, significance, effect on product already delivered, effect on ris | 7.3.9; D2 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-010 The project completes with an e-signature only through a mandatory gate: ≥ 1 approved input; | 7.3.2, 7.3.4–7.3.8 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-011 Project status runs on a versioned workflow (planning → development → completed; | CLAUDE.md rules 5, 6 | M | packages/plugins/ddv/test/ddv.test.ts | Tested |
| DDV-REQ-012 The design file of a project (plan, inputs, outputs, reviews, verification, validation, transfer, changes, wit | 7.3.10, 4.2.5 | M | packages/plugins/ddv/test/ddv.test.ts<br>packages/plugins/ddv/test/isolation.test.ts | Tested |
| DOC-REQ-001 A tenant admin can define document types (e.g. | 4.2.4 | M | packages/plugins/doc/test/setup.test.ts | Tested |
| DOC-REQ-002 A document number is generated from the tenant's numbering scheme when the document is created (e.g. | 4.2.4(e) | M | packages/plugins/doc/test/documents.test.ts | Tested |
| DOC-REQ-003 Form template numbers are derived from the parent document and a form sequence, plus the form revision (RGI: < | 4.2.4(c) | M | packages/plugins/doc/test/forms.test.ts | Tested |
| DOC-REQ-004 The system rejects a second document with the same number, and a second revision with the same number and revi | 4.2.4(e) | M | packages/plugins/doc/test/documents.test.ts | Tested |
| DOC-REQ-005 Numbering schemes support department tokens drawn from the tenant's department list; | 4.2.4(e) | M | packages/plugins/doc/test/documents.test.ts | Tested |
| DOC-REQ-010 Structured documents are authored as sections defined by the tenant's document template (RGI SOP template RGI- | 4.2.4(e) | M | packages/plugins/doc/test/sections.test.ts | Tested |
| DOC-REQ-011 A section may be marked "Not applicable" explicitly. | 4.2.4(a) | M | packages/plugins/doc/test/sections.test.ts | Tested |
| DOC-REQ-012 Numbered procedure steps keep stable step numbers within a revision (e.g. | 4.2.4(c) | M | packages/plugins/doc/test/sections.test.ts | Tested |
| DOC-REQ-013 File-based documents (drawings, external documents, legacy scans) are stored as uploaded files with metadata,  | 4.2.4(e)(g) | M | packages/plugins/doc/test/files.test.ts | Tested |
| DOC-REQ-014 Only one open draft revision may exist per document. | 4.2.4(c) | M | packages/plugins/doc/test/sections.test.ts | Tested |
| DOC-REQ-015 Links from a revision to annexures (forms), references and cross-referenced documents are stored as links, not | 4.2.4(c) | M | packages/plugins/doc/test/sections.test.ts | Tested |
| DOC-REQ-016 Assisted import of an existing .docx SOP into the template sections, for the author to check and correct befor | 4.2.4 | S | packages/plugins/doc/test/legacy.test.ts | Tested |
| DOC-REQ-020 Revision lifecycle runs on a versioned workflow definition. | 4.2.4(a)(b) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-021 Each approval step is an e-signature with a meaning shown to the signer. | 4.2.4(a) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-022 Segregation of duties: preparer, checker and approver of one revision are three different users. | 4.2.4(a), 5.5.1 | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-023 Changes to a document are approved by the same function that approved the original, or by a designated functio | 4.2.4 (para. "changes … reviewed and approved either by the original approving function or another designated function") | M | — | Not yet built |
| DOC-REQ-024 A new revision requires a reason for change and the list of changed sections. | 4.2.4(c) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-025 Users can compare two revisions section by section | 4.2.4(c) | S | packages/plugins/doc/test/search-compare.test.ts | Tested |
| DOC-REQ-026 A revision cannot be approved without an effective date. | 4.2.4(a)(d) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-027 Effectivity gate doc.revision.make_effective: if the tenant enables it, required training (PEO) must be comple | 4.2.4(d), 6.2 | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-028 When a revision becomes Effective, the previous Effective revision becomes Superseded in the same transaction. | 4.2.4(h) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-029 A document can be withdrawn (made Obsolete without replacement) through a signed transition with a reason | 4.2.4(h) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-030 Each revision records whether retraining is required. | 6.2 | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-040 The revision-due date is computed from the effective date by the document type's rule. | 4.2.4(b) | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-041 Periodic review is its own workflow on the Effective revision, with outcome "no change" or "revision needed",  | 4.2.4(b) | M | packages/plugins/doc/test/periodic-review.test.ts | Tested |
| DOC-REQ-042 For a "no change" outcome, the tenant setting decides whether (a) a new revision number is issued with the gen | 4.2.4(b) | M | packages/plugins/doc/test/periodic-review.test.ts | Tested |
| DOC-REQ-043 Reminders are sent before the revision-due date (default 30/15/0 days, configurable). | 4.2.4(b) | M | packages/plugins/doc/test/periodic-review.test.ts | Tested |
| DOC-REQ-044 Reviews overdue at any time are visible on a dashboard and in the master document list | 4.2.4(b) | M | packages/plugins/doc/test/dashboard.test.ts | Tested |
| DOC-REQ-050 By default users see and open only the current Effective revision. | 4.2.4(d)(h) | M | packages/plugins/doc/test/access.test.ts | Tested |
| DOC-REQ-051 Each document has a distribution list (roles, departments, named users). | 4.2.4(d) | M | packages/plugins/doc/test/distribution.test.ts | Tested |
| DOC-REQ-052 Read acknowledgement: users on the distribution list confirm "read and understood" with a timestamp. | 4.2.4(d), 6.2(d) | S | packages/plugins/doc/test/distribution.test.ts | Tested |
| DOC-REQ-053 Optional printed controlled copies: issue register with copy number, issued to/by/on, and retrieval record whe | 4.2.4(d)(h) | S | — | Not yet built |
| DOC-REQ-054 Every PDF printed or downloaded outside the controlled-copy process is stamped "Uncontrolled when printed" wit | 4.2.4(h) | M | packages/plugins/doc/test/pdf.test.ts | Tested |
| DOC-REQ-060 Structured revisions render to PDF in the tenant layout. | 4.2.4(e) | M | packages/plugins/doc/test/pdf.test.ts | Tested |
| DOC-REQ-061 The approved PDF of each revision is stored with its SHA-256 hash and is the copy shown to users. | 4.2.4(e)(g) | M | packages/plugins/doc/test/pdf.test.ts | Tested |
| DOC-REQ-062 Superseded and obsolete PDFs are watermarked SUPERSEDED / OBSOLETE when displayed or printed | 4.2.4(h) | M | packages/plugins/doc/test/pdf.test.ts | Tested |
| DOC-REQ-070 Register of external-origin documents (e.g. | 4.2.4(f) | M | packages/plugins/doc/test/external.test.ts | Tested |
| DOC-REQ-071 Form templates are controlled documents: their field schema is versioned with the form revision. | 4.2.4, 4.2.5 | M | packages/plugins/doc/test/forms.test.ts | Tested |
| DOC-REQ-072 QMS scope register: scope statement, regulatory roles per jurisdiction (manufacturer, importer, authorized rep | 4.1.1, 4.2.2(a) | S | packages/plugins/doc/test/audit-scope.test.ts | Tested |
| DOC-REQ-073 Medical device file index per product family, organised by 4.2.3 a–f: links to documents and records with comp | 4.2.3 | L | — | Not yet built |
| DOC-REQ-080 Tenant admins with QA permission maintain retention classes (record/document type, anchor such as approval dat | 4.2.4, 4.2.5 | M | packages/plugins/doc/test/retention.test.ts | Tested |
| DOC-REQ-081 Superseded and obsolete revisions are kept at least until their computed retain-until date. | 4.2.4 (obsolete copy retention), 4.2.5 | M | packages/plugins/doc/test/retention.test.ts | Tested |
| DOC-REQ-090 Master Document List: live register (doc no., title, type, department, revision, status, effective date, next  | 4.2.4(c) | M | packages/plugins/doc/test/master-list.test.ts | Tested |
| DOC-REQ-091 Full-text search over Effective documents of the user's tenant (title, number, section text) | 4.2.4(d)(e) | M | packages/plugins/doc/test/search-compare.test.ts | Tested |
| DOC-REQ-092 Permissions per document type and department: create/author, check, approve, view superseded, administer. | 5.5.1, 4.2.4 | M | packages/plugins/doc/test/access.test.ts | Tested |
| DOC-REQ-093 Every create, edit, transition, signature, print/download and configuration change on DOC data is in the kerne | 4.2.4, 4.2.5 | M | packages/plugins/doc/test/audit-scope.test.ts | Tested |
| DOC-REQ-094 Events published: doc.revision.effective, doc.revision.superseded, doc.revision.obsoleted, doc.periodic_review | — | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-095 Document ownership can be reassigned (e.g. | 4.2.4 | M | packages/plugins/doc/test/access.test.ts | Tested |
| DOC-REQ-096 Legacy import: existing documents can be imported with their revision history as recorded (marked "migrated"), | 4.2.4, 4.2.5 | M | packages/plugins/doc/test/legacy.test.ts | Tested |
| DOC-REQ-097 Data quality checks on import: missing effective date, duplicate number/revision, missing annexure targets and | 4.2.4 | M | packages/plugins/doc/test/legacy.test.ts | Tested |
| DOC-REQ-098 "My tasks": each user sees the revisions waiting for an action they may perform (prepare/submit their drafts,  | 5.5.1; brief §5 (role-based dashboards) | S | packages/plugins/doc/test/dashboard.test.ts<br>packages/plugins/doc/test/periodic-review.test.ts | Tested |
| DOC-REQ-099 When a revision is approved, doc.revision.approved is published with the facts other modules need (document, n | 6.2, 4.2.4 | M | packages/plugins/doc/test/lifecycle.test.ts | Tested |
| DOC-REQ-100 Each successful revision action notifies the people concerned, in the app and by e-mail: submit → everyone who | 5.5.3, 4.2.4; user request 2026-12-01 | M | packages/plugins/doc/test/notifications.test.ts | Tested |
| EMAIL-REQ-001 Mails are sent through the Resend HTTP API with the tenant/deployment's API key and sender address. | ARCHITECTURE §10; KER-REQ-176 |  | packages/adapters/email/test/email.test.ts | Tested |
| EMAIL-REQ-002 A notification mail contains only the notification title and an absolute link into the application (no record  | KER-REQ-176; ARCHITECTURE §11 |  | packages/adapters/email/test/email.test.ts | Tested |
| EMAIL-REQ-003 Without a configured provider (local development) mails are printed instead of sent | CLAUDE.md (local demo) |  | packages/adapters/email/test/email.test.ts | Tested |
| EQP-REQ-001 An EQP admin sets the equipment numbering and the reminder days before calibration and maintenance due dates. | 6.3, 7.6; brief M-09 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-002 Equipment is registered with number, name, kind (process, measuring instrument, utility, facility), location,  | 6.3, 7.6 a–c; brief M-09, M-19 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-003 Each piece of equipment can have a calibration interval and a maintenance interval in months; | 6.3, 7.6 a; brief M-09 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-004 A calibration record (date, provider, certificate reference, as-found within tolerance yes/no, as-left result, | 7.6 d; brief M-09, M-19 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-005 QA (eqp.impact.assess) signs the impact assessment of an out-of-tolerance or overdue instrument: period affect | 7.6 (validity of previous results); brief M-19 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-006 Maintenance records (preventive maintenance with checklist, or breakdown with root cause and impact on product | 6.3; brief M-09 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-007 Equipment status changes run on a versioned workflow: out of service (reason), return to service (signed; | 6.3, 7.6; D2 EquipmentStatusProvider | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-008 History per equipment (calibrations, maintenance, assessments, status changes); | 6.3, 7.6, 4.2.5; brief M-09 | M | packages/plugins/eqp/test/eqp.test.ts | Tested |
| EQP-REQ-010 An EQP admin defines monitored areas (name, classification such as ISO 7) and their parameters (name, unit, al | 6.4.1, 6.4.2; brief M-10; Q-029 | M | packages/plugins/eqp/test/environment.test.ts | Tested |
| EQP-REQ-011 The monitoring team (eqp.monitor) records readings (parameter, value, time, optional lab-report reference); | 6.4.2; brief M-10 | M | packages/plugins/eqp/test/environment.test.ts | Tested |
| EQP-REQ-012 A reading beyond an alert or action limit opens an excursion and notifies the QA Head; | 6.4.2, 8.3; brief M-10 | M | packages/plugins/eqp/test/environment.test.ts | Tested |
| EQP-REQ-013 The QA Head (eqp.excursion.disposition) signs the excursion disposition: impact, batches affected by time wind | 6.4.2, 8.3; brief M-10 | M | packages/plugins/eqp/test/environment.test.ts | Tested |
| EQP-REQ-014 An entry check records a person entering an area with the answers to the area's checklist; | 6.4.1 b–c; brief M-10 | M | packages/plugins/eqp/test/environment.test.ts | Tested |
| EQP-REQ-015 Trend per parameter (readings over a period with the limits), excursion log with open / closed status, tenant  | 6.4.2, 8.4; brief M-10 | M | packages/plugins/eqp/test/environment.test.ts | Tested |
| KER-REQ-001 The repository is a pnpm + Turborepo monorepo with packages/kernel and packages/plugins/*. | 4.1.6; CLAUDE.md (reproducible builds) |  | packages/kernel/test/build-rules.test.ts | Tested |
| KER-REQ-002 CI fails unless line, branch, function and statement coverage are each 100% for every package. | CLAUDE.md (coverage rule) |  | packages/kernel/test/build-rules.test.ts | Tested |
| KER-REQ-003 A lint rule fails the build when the kernel imports from a plugin, or a plugin imports from another plugin | CLAUDE.md architecture rule 1 |  | packages/kernel/test/boundaries.test.ts | Tested |
| KER-REQ-004 Every exported function and constant of every package is documented in docs/api/<package>.md; | User request 2026-11-30; 4.1.6 (validation evidence) |  | packages/adapters/auth/test/api-docs.test.ts<br>packages/adapters/email/test/api-docs.test.ts<br>packages/adapters/storage/test/api-docs.test.ts<br>packages/kernel/test/api-docs.test.ts<br>packages/plugins/cus/test/api-docs.test.ts<br>packages/plugins/ddv/test/api-docs.test.ts<br>packages/plugins/doc/test/api-docs.test.ts<br>packages/plugins/eqp/test/api-docs.test.ts<br>packages/plugins/mgt/test/api-docs.test.ts<br>packages/plugins/ops/test/api-docs.test.ts<br>packages/plugins/peo/test/api-docs.test.ts<br>packages/plugins/qev/test/api-docs.test.ts<br>packages/plugins/sup/test/api-docs.test.ts<br>packages/plugins/val/test/api-docs.test.ts | Tested |
| KER-REQ-010 Every tenant-owned table has tenant_id uuid NOT NULL, Row-Level Security enabled **and forced**, and a tenant- | 4.2.5 (security, integrity); CLAUDE.md |  | packages/kernel/test/rls.test.ts | Tested |
| KER-REQ-011 The runtime database role cannot bypass RLS, does not own the tables, and has no DDL rights | CLAUDE.md |  | packages/kernel/test/rls.test.ts | Tested |
| KER-REQ-012 The tenant is set only per transaction (SET LOCAL semantics) by the kernel withTenant helper. | CLAUDE.md |  | packages/kernel/test/with-tenant.test.ts | Tested |
| KER-REQ-013 Queries on tenant tables without a tenant context fail. | CLAUDE.md (fail closed) |  | packages/kernel/test/rls.test.ts | Tested |
| KER-REQ-014 Inside tenant A's context, tenant B's rows cannot be read, inserted, updated or deleted | CLAUDE.md (isolation tests) |  | packages/kernel/test/rls.test.ts | Tested |
| KER-REQ-020 Audit events are appended only through the kernel append function. | 4.2.4, 4.2.5; CLAUDE.md (append-only, no UPDATE/DELETE grants) |  | packages/kernel/test/audit.test.ts | Tested |
| KER-REQ-021 UPDATE, DELETE and TRUNCATE on the audit table are rejected for every role, including the table owner | 4.2.5 (changes to records remain identifiable) |  | packages/kernel/test/audit.test.ts | Tested |
| KER-REQ-022 Each tenant's audit events form a gap-free sequence (1, 2, 3…) that stays gap-free under concurrent appends | 4.2.5; ARCHITECTURE §7.1 |  | packages/kernel/test/audit.test.ts | Tested |
| KER-REQ-023 Each event stores hash = SHA-256(prev_hash ‖ canonical event text); | CLAUDE.md (hash-chained rows) |  | packages/kernel/test/audit.test.ts | Tested |
| KER-REQ-024 A verification function recomputes a tenant's chain and reports the first broken sequence number, or OK with t | ARCHITECTURE §7.1 |  | packages/kernel/test/audit.test.ts | Tested |
| KER-REQ-025 An audit event records who (actor), what (action, record type, id, version), when (database clock, UTC), befor | 4.2.5; brief §5 |  | packages/kernel/test/audit.test.ts | Tested |
| KER-REQ-030 Database migrations are plain SQL files applied in name order, each in its own transaction, and recorded with  | ADR-0001; 4.1.6 (controlled change) |  | packages/kernel/test/migrate.test.ts | Tested |
| KER-REQ-031 The runner refuses to continue if an already applied migration file has changed (checksum mismatch) | 4.1.6 |  | packages/kernel/test/migrate.test.ts | Tested |
| KER-REQ-032 Runtime configuration (database URL) is validated at start-up; | *(engineering)* |  | packages/kernel/test/config.test.ts | Tested |
| KER-REQ-100 Each tenant has its own users. | 5.5.1; ARCHITECTURE §8.1 |  | packages/kernel/test/identity.test.ts | Tested |
| KER-REQ-101 Roles and their permissions are defined per tenant. | 5.5.1 |  | packages/kernel/test/identity.test.ts | Tested |
| KER-REQ-102 Assigning or removing a role needs a reason, is written to the audit trail, and publishes kernel.user.role_cha | 5.5.1, 4.2.5; PLUGIN_CONTRACT §4 |  | packages/kernel/test/identity.test.ts | Tested |
| KER-REQ-103 A user can change their own display name; | 5.5.1, 4.2.5; user request 2026-12-01 | M | packages/kernel/test/identity.test.ts | Tested |
| KER-REQ-104 An administrator (kernel.user.admin) can delete a user who never did anything: no audit event, signature, reco | 5.5.1; 4.2.5 |  | packages/kernel/test/identity.test.ts | Tested |
| KER-REQ-110 A numbering scheme is defined per tenant as a pattern with exactly one {SEQ} token, other {TOKEN} placeholders | 4.2.4(e); CLAUDE.md (patterns per tenant) |  | packages/kernel/test/numbering.test.ts | Tested |
| KER-REQ-111 Numbers are gap-free per tenant, scheme and token values (e.g. | 4.2.4(e); DOC-REQ-002 |  | packages/kernel/test/numbering.test.ts | Tested |
| KER-REQ-112 Numbers are rendered with zero padding (RGI-SOP-SCM-007); | 4.2.4(e) |  | packages/kernel/test/numbering.test.ts | Tested |
| KER-REQ-113 Requesting a number with a missing, unknown or malformed token value, or an unknown scheme, fails with a clear | 4.2.4(e) |  | packages/kernel/test/numbering.test.ts | Tested |
| KER-REQ-120 Events are stored in the outbox in the same transaction as the state change; | ADR-0003 |  | packages/kernel/test/events.test.ts | Tested |
| KER-REQ-121 Each event has a type <plugin>.<entity>.<verb>, a version ≥ 1, a JSON payload, the actor from the transaction  | PLUGIN_CONTRACT §4 |  | packages/kernel/test/events.test.ts | Tested |
| KER-REQ-122 The dispatcher delivers each event to each subscriber of its type at most once successfully: the subscriber's  | PLUGIN_CONTRACT §4 (idempotency) |  | packages/kernel/test/events.test.ts | Tested |
| KER-REQ-123 A failing subscriber is retried on later runs; | PLUGIN_CONTRACT §4 (dead-letter) |  | packages/kernel/test/events.test.ts | Tested |
| KER-REQ-124 Dispatch runs per tenant: one tenant's run never delivers another tenant's events | CLAUDE.md (jobs isolation) |  | packages/kernel/test/events.test.ts | Tested |
| KER-REQ-130 A gate passes only if every evaluated check passes. | CLAUDE.md rule 7; PLUGIN_CONTRACT §6 |  | packages/kernel/test/gates.test.ts | Tested |
| KER-REQ-131 When the plugin providing a check is not enabled for the tenant, the tenant's setting for that check decides:  | PLUGIN_CONTRACT §6 |  | packages/kernel/test/gates.test.ts | Tested |
| KER-REQ-132 Checks marked mandatory, and kernel checks, are always evaluated | PLUGIN_CONTRACT §6 |  | packages/kernel/test/gates.test.ts | Tested |
| KER-REQ-133 A check that throws an error counts as failed (fail closed), with the error message as the reason | CLAUDE.md rule 7 |  | packages/kernel/test/gates.test.ts | Tested |
| KER-REQ-134 Every gate evaluation is stored with gate name, context, outcome, per-check results, actor and time | CLAUDE.md rule 7 (audit-logged) |  | packages/kernel/test/gates.test.ts | Tested |
| KER-REQ-140 A signature is created only for the signed-in user (the transaction's user), only if that user is active and t | 4.2.4, 4.2.5; ARCHITECTURE §7.2 |  | packages/kernel/test/esignature.test.ts | Tested |
| KER-REQ-141 A signature stores signer, database time, meaning (required), optional reason, record type/id/version, the SHA | ARCHITECTURE §7.2 |  | packages/kernel/test/esignature.test.ts | Tested |
| KER-REQ-142 A rejected signature attempt (wrong credentials, other user, inactive user) creates no signature but is writte | 4.2.5; ARCHITECTURE §11 |  | packages/kernel/test/esignature.test.ts | Tested |
| KER-REQ-143 Signatures cannot be changed or deleted by any role | 4.2.5 |  | packages/kernel/test/esignature.test.ts | Tested |
| KER-REQ-144 A signature can be checked against the record's current content: it still matches only if the content hash is  | ARCHITECTURE §7.2 (binding) |  | packages/kernel/test/esignature.test.ts | Tested |
| KER-REQ-145 The content hash uses a canonical JSON form (sorted keys), so the same content always gives the same hash | ARCHITECTURE §7.2 |  | packages/kernel/test/esignature.test.ts | Tested |
| KER-REQ-150 A workflow is defined as data (states, initial state, final states, transitions). | CLAUDE.md rule 5; 4.1.6 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-151 A workflow instance is started for one record (one instance per record type + id) in the definition's initial  | ARCHITECTURE §6 (pinning) |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-152 An action is allowed only from the states its transition lists. | CLAUDE.md rule 6; 4.2.5 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-153 Only a signed-in, active user holding the transition's permission may perform it | 5.5.1 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-154 Segregation of duties: a transition can forbid the user who performed named earlier actions on the same instan | 5.5.1, 4.2.4(a); D1 §3.11 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-155 A transition can require a reason | 4.2.4, 4.2.5 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-156 A transition can name gates. | CLAUDE.md rule 7 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-157 A transition can require an e-signature with the meaning fixed by the definition. | 4.2.4(a); ARCHITECTURE §7.2 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-158 A successful transition changes the state, appends a step to the instance history (action, states, user, signa | CLAUDE.md rule 4 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-159 Concurrent changes are safe: transitions on one instance are serialised, and a caller can pass the instance ve | DOC-REQ-014 (concurrent edits) |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-160 A refused attempt (not allowed, closed, no user, permission, segregation of duties, missing reason, gate failu | 4.2.5; ARCHITECTURE §11 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-161 Instance history steps cannot be changed or deleted by any role | 4.2.5 |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-162 A workflow instance for a migrated record can start in a declared state (e.g. | 4.2.4, 4.2.5 (migration) |  | packages/kernel/test/workflow.test.ts | Tested |
| KER-REQ-170 A due item ties a due date to a record (kind + record type + id). | brief §5 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-171 Completing or cancelling a due item stops all its reminders and escalations | brief §5 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-172 Reminders are sent at configured offsets before the due date (e.g. | brief M-01; DOC-REQ-043 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-173 Once the due date has passed, an overdue notice is sent once | brief §5 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-174 If an escalation date is set and passed, the item is escalated once to the users holding the escalation permis | brief §5 (auto-escalation) |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-175 Recipients are the assigned user, or else every active user holding the assigned permission | 5.5.1 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-176 Each notification is stored in the user's in-app inbox and sent through a Notifier port with only a title and  | ARCHITECTURE §10.2, §11 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-177 The due scan runs per tenant, can run any number of times without duplicating notifications, and catches up af | ARCHITECTURE §3 |  | packages/kernel/test/due.test.ts | Tested |
| KER-REQ-178 A workflow state can define a due period, assigned permission and escalation. | ARCHITECTURE §6 (SLA) |  | packages/kernel/test/workflow-due.test.ts | Tested |
| KER-REQ-179 Users see how many of their notifications are unread and mark their own notifications read (one or all); | 5.5.3 (internal communication) |  | packages/kernel/test/notify-read.test.ts | Tested |
| KER-REQ-180 Uploads are requested first: content type and size are checked against allowed limits; | CLAUDE.md (tenant prefix, signed URLs); ADR-0006 |  | packages/kernel/test/files.test.ts | Tested |
| KER-REQ-181 An upload is confirmed only if the stored object exists with the declared size. | 4.2.4(g), 4.2.5 (integrity) |  | packages/kernel/test/files.test.ts | Tested |
| KER-REQ-182 A download URL (valid at most 5 minutes) is issued only for a stored file of the current tenant. | CLAUDE.md; DOC-REQ-093 |  | packages/kernel/test/files.test.ts | Tested |
| KER-REQ-183 File records cannot be deleted by the application; | 4.2.4(g), 4.2.5 |  | packages/kernel/test/files.test.ts | Tested |
| KER-REQ-184 Files the system generates itself (e.g. | 4.2.4(e)(g), 4.2.5 |  | packages/kernel/test/files-generated.test.ts | Tested |
| KER-REQ-190 A form schema lists fields (key, label, type text / long text / number / date / yes-no / choice, required, lim | D2 change #5; DOC-REQ-071 |  | packages/kernel/test/forms.test.ts | Tested |
| KER-REQ-191 Submitted data is validated against the schema: required fields, types, limits, allowed options; | 4.2.5 (records legible, complete) |  | packages/kernel/test/forms.test.ts | Tested |
| KER-REQ-192 A form record stores the form number and template version supplied by the ControlledTemplateProvider port, and | 4.2.4, 4.2.5; PLUGIN_CONTRACT §5 |  | packages/kernel/test/forms.test.ts | Tested |
| KER-REQ-193 Form records are never changed. | CLAUDE.md rule 6; 4.2.5 (changes identifiable) |  | packages/kernel/test/forms.test.ts | Tested |
| KER-REQ-194 Fields classified as health information are masked when read by a user without the permission to view health d | 4.2.5 (confidential health information); Q-015 |  | packages/kernel/test/forms.test.ts | Tested |
| KER-REQ-200 Every plugin declares a manifest that is validated: id (short lower-case), semantic version, kernel API range, | CLAUDE.md rule 3 |  | packages/kernel/test/manifest.test.ts | Tested |
| KER-REQ-201 A plugin may only declare permissions, record types, workflows and published events in its own namespace (<id> | PLUGIN_CONTRACT §1, §4 |  | packages/kernel/test/manifest.test.ts | Tested |
| KER-REQ-202 The set of installed plugins is checked as a whole: plugin ids are unique, every hard dependency is present, a | PLUGIN_CONTRACT §3 |  | packages/kernel/test/manifest.test.ts | Tested |
| KER-REQ-210 A lot (material or product) is registered with a lot number unique per tenant, item, optional quantity and uni | D2 change 4; 7.5.8 |  | packages/kernel/test/lots.test.ts | Tested |
| KER-REQ-211 Any module can place a hold on a lot with its source, reference and reason, and lift it with a reason; | D2 change 4; D1 §3.6 |  | packages/kernel/test/lots.test.ts | Tested |
| KER-REQ-212 A lot's status changes to released or rejected (or back to quarantine) only with a reason and the acting user; | 7.5.8, 8.2.6; D1 8.2.6 |  | packages/kernel/test/lots.test.ts | Tested |
| KER-REQ-213 lotUsable answers whether a lot is released and has no active hold, for release, issue and dispatch interlocks | D2 change 4 |  | packages/kernel/test/lots.test.ts | Tested |
| MGT-REQ-001 An MGT admin defines assessing functions (e.g. | 4.1.4; brief M-05; QM p46 | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-002 A change initiator raises a change request: type, title, description, reason, impacted processes / ISO clauses | 4.1.4, 5.4.2; brief M-05 | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-003 The change runs on a versioned workflow definition: Draft → Impact assessment → Implementation → Closed, or Re | 4.2.4, 4.2.5; CLAUDE.md rule 5 | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-004 Each required function records a signed impact assessment: impact on the QMS, impact on the device and its reg | 4.1.4; brief M-05 | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-005 When the change is approved, its action checklist is generated from the type's template; | 4.1.4; brief M-05 | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-006 An action that names a controlled document is completed automatically when a new revision of that document bec | brief M-05 (link M-01) | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-007 The QA Head closes the change with closure evidence and an e-signature only when every action is done or cance | 4.1.4, 4.2.5; brief M-05 | M | packages/plugins/mgt/test/change.test.ts | Tested |
| MGT-REQ-008 Change register and "my change tasks" lists; | 4.2.5; CLAUDE.md | M | packages/plugins/mgt/test/change.test.ts<br>packages/plugins/mgt/test/manifest.test.ts | Tested |
| MGT-REQ-010 Top management (mgt.policy.approve) publishes the quality policy as a new numbered version with an e-signature | 5.3; brief M-04 | M | packages/plugins/mgt/test/policy-objectives.test.ts | Tested |
| MGT-REQ-011 Publishing a policy version notifies every active user, who confirms they have read and understood it; | 5.3 (communicated, understood); D1 5.3 | M | packages/plugins/mgt/test/policy-objectives.test.ts | Tested |
| MGT-REQ-012 The Management Representative (mgt.objective.manage) defines measurable quality objectives: reference, stateme | 5.4.1; brief M-04 | M | packages/plugins/mgt/test/policy-objectives.test.ts | Tested |
| MGT-REQ-013 The objective owner or the Management Representative records the actual value for a period; | 5.4.1, 4.2.5 | M | packages/plugins/mgt/test/policy-objectives.test.ts | Tested |
| MGT-REQ-014 Each period is rated against the target: met (green) or not met (red); | brief M-04; D1 §4 (optional, Q-035) | S | packages/plugins/mgt/test/policy-objectives.test.ts | Tested |
| MGT-REQ-015 Objectives dashboard: every active objective with its latest value, status and trend, and each objective's ful | 5.4.1; brief M-04 | M | packages/plugins/mgt/test/policy-objectives.test.ts | Tested |
| MGT-REQ-020 HR/Admin (mgt.org.manage) maintains positions: title, department, reporting line (another position), holders ( | 5.5.1; brief M-06 | M | packages/plugins/mgt/test/organisation.test.ts | Tested |
| MGT-REQ-021 HR/Admin maintains the processes and the RACI matrix (Responsible, Accountable, Consulted, Informed per proces | 5.5.1; brief M-06 | M | packages/plugins/mgt/test/organisation.test.ts | Tested |
| MGT-REQ-022 The QA Head (mgt.org.approve) approves the current org chart and RACI matrix as a numbered, signed, read-only  | 5.5.1, 4.2.4; brief M-06 trigger | M | packages/plugins/mgt/test/organisation.test.ts | Tested |
| MGT-REQ-023 Top management (mgt.policy.approve) appoints the Management Representative with an e-signature and a start dat | 5.5.2; brief M-06 | M | packages/plugins/mgt/test/organisation.test.ts | Tested |
| MGT-REQ-024 Holders of mgt.comm.log record internal communications (meeting, notice, other): date, subject, participants,  | 5.5.3; brief M-06 | M | packages/plugins/mgt/test/organisation.test.ts | Tested |
| MGT-REQ-030 An MGT admin sets the review numbering and an optional review interval in months (Q-025); | 5.6.1; brief M-07 | M | packages/plugins/mgt/test/review.test.ts | Tested |
| MGT-REQ-031 The Management Representative (mgt.review.prepare) plans a numbered review: title, planned date, review period | 5.6.1; brief M-07 | M | packages/plugins/mgt/test/review.test.ts | Tested |
| MGT-REQ-032 The review pack has one section per required input 5.6.2 a–l. | 5.6.2; brief M-07; D1 5.6.2 | M | packages/plugins/mgt/test/review.test.ts | Tested |
| MGT-REQ-033 Decisions are recorded as outputs tagged 5.6.3 a–d (improvement of the QMS, improvement of product for custome | 5.6.3; brief M-07; D1 5.6.3 | M | packages/plugins/mgt/test/review.test.ts | Tested |
| MGT-REQ-034 The chair approves the minutes with an e-signature only when every input section has data or a note and at lea | 5.6.1, 4.2.5; brief M-07 | M | packages/plugins/mgt/test/review.test.ts | Tested |
| MGT-REQ-035 Review register with status and open actions; | 5.6.2 i; brief M-07 | M | packages/plugins/mgt/test/review.test.ts | Tested |
| OPS-REQ-001 An OPS admin sets the batch numbering and defines products with versioned routes: ordered steps with kind (ope | 7.5.1; brief M-15 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-002 A batch is opened for a product with a planned quantity on the product's current route version; | 7.5.1, 7.5.8; brief M-15 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-003 Steps are recorded in sequence, each e-signed by the operator with the parameter values and equipment used; | 7.5.1, 7.5.6, 7.6; brief M-15 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-004 A value outside its acceptance range is flagged as a deviation and QA is told; | 7.5.1, 8.3; brief M-15 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-005 After the last step the batch is completed with quantities produced and rejected (reconciliation) | 7.5.1 (quantity manufactured / approved); brief M-15 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-006 QA (ops.release) releases or rejects the batch with an e-signature; | 8.2.6, 7.5.8; D1 8.2.6 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-007 The device history record of a batch compiles route version, steps with values, operators, equipment, deviatio | 7.5.1, 4.2.5; brief M-15 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-008 Material lots consumed are recorded per batch; | 7.5.9, 8.3.3; brief M-17 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| OPS-REQ-009 Batch register with status, my production tasks, tenant isolation | 7.5.1, 4.2.5 | M | packages/plugins/ops/test/ops.test.ts | Tested |
| PEO-REQ-001 A PEO admin configures training per tenant: when training is assigned (on **approval** or on **effectivity** o | 6.2; QM p47; Q-001, Q-040 | M | packages/plugins/peo/test/setup.test.ts | Tested |
| PEO-REQ-002 Training matrix: for a document type and a department (or every department) the tenant lists the roles whose h | 6.2(a); QM p56; Q-060 | M | packages/plugins/peo/test/setup.test.ts | Tested |
| PEO-REQ-010 When a revision that requires training reaches the configured point (approved or effective), every active user | 6.2(b), 6.2(e) | M | packages/plugins/peo/test/assign.test.ts | Tested |
| PEO-REQ-011 A reconcile job assigns training that is missing, e.g. | 6.2; brief M-08 (role change) | M | packages/plugins/peo/test/assign.test.ts | Tested |
| PEO-REQ-012 When a revision is superseded or made obsolete, its open assignments are cancelled with their due items; | 6.2(e); 4.2.5 | M | packages/plugins/peo/test/assign.test.ts | Tested |
| PEO-REQ-020 A trainer keeps a question bank per revision: true/false questions with their key, and fill-in questions with  | 6.2(c); QA-002-F03; D1B T-1, T-4 | M | packages/plugins/peo/test/assessment.test.ts | Tested |
| PEO-REQ-021 A trainee takes the assessment of their own assignment and signs it ("Trained — assessment submitted"). | 6.2(c), 6.2(e); D1B T-3, T-5, T-6; Q-001, Q-039 | M | packages/plugins/peo/test/assessment.test.ts | Tested |
| PEO-REQ-022 If a revision has no question bank, the trainee completes training with a signed "Read and understood" acknowl | 6.2(d); Q-059 | M | packages/plugins/peo/test/assessment.test.ts | Tested |
| PEO-REQ-023 A trainer verifies a passed attempt (or an acknowledgement) with an e-signature ("Training verified"). | 6.2(e); QA-002-F03 (trainer signature); Q-061 | M | packages/plugins/peo/test/assessment.test.ts | Tested |
| PEO-REQ-030 PEO checks the gate doc.revision.make_effective: when the tenant requires training before effectivity, the gat | 6.2; QM p47; DOC-REQ-027 | M | packages/plugins/peo/test/gate.test.ts | Tested |
| PEO-REQ-040 Lists: a user's open training (with due dates and status), training waiting for verification (for trainers), a | 6.2(e) | M | packages/plugins/peo/test/lists.test.ts | Tested |
| PEO-REQ-041 People are notified in the app and by e-mail: a trainee when training is assigned (with the due date) and when | 6.2; 5.5.3; user request 2026-12-01 | M | packages/plugins/peo/test/notifications.test.ts | Tested |
| PEO-REQ-050 Every PEO table is tenant-isolated (RLS); | CLAUDE.md multi-tenancy; 4.2.5 | M | packages/plugins/peo/test/assign.test.ts<br>packages/plugins/peo/test/setup.test.ts | Tested |
| QEV-REQ-001 A QEV admin sets the numbering schemes for NCRs and CAPAs, the severity classes (each with the permission need | 8.3.1, 8.5.2; brief M-24, M-26; Q-023 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-002 Anyone with qev.nc.raise raises a numbered NCR: description, stage (incoming, in-process, finished goods, post | 8.3.1; brief M-24 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-003 QA records the evaluation: whether an investigation is needed (with justification if not), and whether an exte | 8.3.1, 8.3.3; D1 8.3.1, 8.3.3 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-004 The disposition (use as is / concession, rework, reject, return to supplier) is e-signed by a holder of the se | 8.3.2, 8.3.4; D1 8.3.2 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-005 NCR closure is e-signed by QA; | 8.3.1, 8.3.4; brief M-24 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-006 A numbered CAPA (corrective or preventive) is raised manually or from an NCR (linked), with source type and re | 8.5.2, 8.5.3; brief M-26 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-007 CAPA workflow (versioned data): investigation → plan review → implementation → effectiveness → closure review  | 8.5.2 a–f; brief M-26 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-008 When every action is done the effectiveness check is scheduled (tenant delay, or a date set by QA); | 8.5.2 f; brief M-26 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-009 NCR and CAPA registers with status and overdue flags, "my quality tasks", audit trail per record; | 8.4, 4.2.5; brief M-24, M-26 | M | packages/plugins/qev/test/qev.test.ts | Tested |
| QEV-REQ-010 The QA Head (qev.audit.manage) plans audits in the programme: numbered, title, type (planned / for cause), sco | 8.2.4; brief M-22 | M | packages/plugins/qev/test/audit.test.ts | Tested |
| QEV-REQ-011 An auditor never audits their own work: the auditor cannot be an auditee, and starting the audit requires the  | 8.2.4; D1 §3.11; Q-030 | M | packages/plugins/qev/test/audit.test.ts | Tested |
| QEV-REQ-012 The audit checklist (question and reference, e.g. | 8.2.4; brief M-22 | M | packages/plugins/qev/test/audit.test.ts | Tested |
| QEV-REQ-013 Findings (observation, minor NC, major NC) with description and reference; | 8.2.4, 8.5.2; brief M-22 | M | packages/plugins/qev/test/audit.test.ts | Tested |
| QEV-REQ-014 Audit workflow: planned → in progress → reported → closed, or cancelled from planned with a reason. | 8.2.4; brief M-22 | M | packages/plugins/qev/test/audit.test.ts | Tested |
| QEV-REQ-015 Audit programme view per year: planned date, status, overdue (planned date passed, not started), findings by g | 8.2.4, 5.6.2; brief M-22 | M | packages/plugins/qev/test/audit.test.ts | Tested |
| QEV-REQ-016 Raising an NCR whose lot reference matches a registered lot places a hold on that lot (source qev.nc, the NCR  | 8.3.1, 7.5.8; brief M-24 | M | packages/plugins/qev/test/lot-hold.test.ts | Tested |
| STORAGE-REQ-001 The server writes, reads and inspects objects in the store with a server-only key; | KER-REQ-181, 184 |  | packages/adapters/storage/test/storage.test.ts | Tested |
| STORAGE-REQ-002 Browsers only receive signed download links valid for at most 5 minutes. | CLAUDE.md; KER-REQ-180, 182 |  | packages/adapters/storage/test/storage.test.ts | Tested |
| STORAGE-REQ-003 The bucket is private: it is created private, and a public bucket is refused | CLAUDE.md (access only via signed URLs) |  | packages/adapters/storage/test/storage.test.ts | Tested |
| SUP-REQ-001 An SUP admin defines supplier classes (e.g. | 7.4.1, 4.1.5; D1B §5.3; Q-004 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-002 Purchase/SCM (sup.supplier.manage) registers suppliers in the QMS: name, SAP Business Partner code (optional,  | 7.4.1; D1B §5.4 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-003 Approval is per supplier and scope and runs on a versioned workflow: pending → approved; | 7.4.1; D1B §5.2; CLAUDE.md rule 5 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-004 Approval is blocked until the supplier has a class, and, when its class requires an agreement, an effective qu | 4.1.5, 7.4.1; D1B §5.6 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-005 Quality agreements per supplier: title, reference (e.g. | 4.1.5, 7.4.2; D1B §5.3 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-006 Supplier evaluations: tenant-defined criteria with weights (Q-005), a score per criterion (0–100), weighted to | 7.4.1; brief M-14; D1B §5.3 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-007 Approved Vendor List: every supplier × scope with status, class, approval date, agreement status and review du | 7.4.1; brief M-14 (AVL with re-evaluation dates) | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| SUP-REQ-008 Every SUP table is tenant-isolated; | 4.2.5; CLAUDE.md; D1B §5.5 | M | packages/plugins/sup/test/suppliers.test.ts | Tested |
| VAL-REQ-001 A VAL admin sets the numbering and the reminder days before revalidation dates. | 7.5.6; brief M-16 | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-002 A validated item is registered: kind (special process, sterile barrier system, sterilization process, software | 4.1.6, 7.5.6, 7.6; D1 §3.2, §3.5 | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-003 Validation evidence is recorded as signed stage records in the current validation cycle: stage (IQ, OQ, PQ, ri | 7.5.6 a–g, 4.1.6; brief M-16 | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-004 QA (val.approve) approves the validation with an e-signature only when every stage required for the item's kin | 7.5.6, 4.1.6; brief M-16 | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-005 Revalidation is triggered with a reason (process, parameter, equipment or software change) by val.execute; | 7.5.6 (revalidation), 4.1.6 (changes); D1 §3.2 | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-006 Status per item on a date: validated, revalidation due (past the date), revalidation required (change), not va | 7.5.6; brief M-16 (block release when overdue) | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-007 Validation status runs on a versioned workflow (not validated → validated ↔ revalidation required → retired); | CLAUDE.md rule 5; 4.2.5 | M | packages/plugins/val/test/val.test.ts | Tested |
| VAL-REQ-008 History per item; | 4.2.5 | M | packages/plugins/val/test/val.test.ts | Tested |
