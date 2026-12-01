# DOC — Document & Records Control: Requirements

**Plugin:** DOC · **Version of this file:** 0.2 (draft) · **Status:** Draft for review, 2026-11-30. Not approved.
**Build status (DOC part 1, 2026-11-30):** implemented with passing tests: DOC-REQ-001, 002, 003, 004, 005, 010, 011, 012, 013, 014, 016, 015, 020, 021, 022, 024, 025, 026, 027, 028, 029, 030, 040, 041, 042, 043, 044, 050, 051, 052, 090 (register), 091, 054, 060, 061, 062, 070, 072, 080, 081, 092, 093, 094, 095, 096, 097, 098, 099, 100 (see docs/validation/RTM.md). All others: not yet built.
Implementation notes: Q-036 is a required install setting (no default); signature meanings are defaults pending Q-056; DOC-REQ-001 approver roles per type and DOC-REQ-023 designated change approvers are not yet per type (one approve permission).
**Plan:** [docs/plans/DOC.md](../plans/DOC.md) · **Sources:** ISO 13485:2016 4.1.1, 4.2.1–4.2.5, 5.5.1, 6.2; [D1](../analysis/01-gap-analysis.md) §2/§3.9; [D1B](../analysis/01B-sop-analysis.md) §1, §3, §4; [D2](../architecture/02-module-consolidation.md) §2.2; [ARCHITECTURE](../architecture/ARCHITECTURE.md); brief M-01, M-02 (admin), M-03.

**Conventions:**
- Each requirement has a stable ID `DOC-REQ-NNN`, never reused. Tests reference it with `@req("DOC-REQ-NNN")`.
- **Priority:** M = MVP release, S = should, in the first DOC release if time allows, L = later release.
- **Source:** where the requirement comes from (ISO clause, brief, RGI QM/SOP, finding). Requirements marked *(assumption)* are not stated in a source and need confirmation.
- **Configurable** values are tenant settings, never hard-coded. A default is shown only where a source gives one.
- Status of every requirement: **Proposed**.

## 1. Document types, numbering and identity

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-001 | A tenant admin can define document types (e.g. Quality Manual, SOP, Work Instruction, Form, Specification, External document). Each type has: code, name, numbering scheme, authoring mode (structured / file-based), default template, workflow definition, review interval rule, retention class, and approver roles | 4.2.4 | brief M-01; D1B §1 | M |
| DOC-REQ-002 | A document number is generated from the tenant's numbering scheme when the document is created (e.g. RGI: `RGI-SOP-<DEPT>-NNN`, `RGI-QM-NNN`), unique within the tenant, never reused, even if the document is withdrawn | 4.2.4(e) | CLAUDE.md; D1B §4.1 | M |
| DOC-REQ-003 | Form template numbers are derived from the parent document and a form sequence, plus the form revision (RGI: `<doc no.>-F<nn>-<rev>`). The revision suffix is computed by the system, not typed | 4.2.4(c) | D1B §1, App D #6 | M |
| DOC-REQ-004 | The system rejects a second document with the same number, and a second revision with the same number and revision, within a tenant | 4.2.4(e) | App D #1 (two SCM-002 Rev 02) | M |
| DOC-REQ-005 | Numbering schemes support department tokens drawn from the tenant's department list; department codes are configurable | 4.2.4(e) | Q-007, Q-050 | M |

## 2. Authoring

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-010 | Structured documents are authored as sections defined by the tenant's document template (RGI SOP template `RGI-SOP-QA-001-F01-00`: 14 sections). Each section has a type (rich text, definitions list, responsibility table, numbered procedure, reference list, abbreviation list) | 4.2.4(e) | CLAUDE.md; D1B §4.1 | M |
| DOC-REQ-011 | A section may be marked "Not applicable" explicitly. A required section can be neither left empty nor silently omitted | 4.2.4(a) | D1B §4.1 | M |
| DOC-REQ-012 | Numbered procedure steps keep stable step numbers within a revision (e.g. 7.1.1), so reasons for change can cite real step numbers | 4.2.4(c) | App D #4 | M |
| DOC-REQ-013 | File-based documents (drawings, external documents, legacy scans) are stored as uploaded files with metadata, SHA-256 hash and a rendered/preview PDF | 4.2.4(e)(g) | brief M-01 | M |
| DOC-REQ-014 | Only one open draft revision may exist per document. Concurrent edits to the same draft are detected (optimistic locking), and the later save is rejected with a message | 4.2.4(c) | *(assumption)* edge case | M |
| DOC-REQ-015 | Links from a revision to annexures (forms), references and cross-referenced documents are stored as links, not text. A revision cannot be approved while it links to a document or form that does not exist; superseded targets produce a warning | 4.2.4(c) | App D #6 | M |
| DOC-REQ-016 | Assisted import of an existing .docx SOP into the template sections, for the author to check and correct before review | 4.2.4 | D1B §6 (seed) | S |

## 3. Review, approval and effectivity

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-020 | Revision lifecycle runs on a versioned workflow definition. RGI default: Draft → In review (Checked) → Approved → Effective → Superseded / Obsolete; all transitions and roles come from the definition | 4.2.4(a)(b) | CLAUDE.md (workflows as data, 3-step approval) | M |
| DOC-REQ-021 | Each approval step is an e-signature with a meaning shown to the signer. RGI default meanings: "Prepared", "Checked — reviewed for adequacy", "Approved for issue" (to be confirmed, Q-056) | 4.2.4(a) | CLAUDE.md; ARCHITECTURE §7.2 | M |
| DOC-REQ-022 | Segregation of duties: preparer, checker and approver of one revision are three different users. Default on; a tenant may relax it only per document type with an audited setting | 4.2.4(a), 5.5.1 | D1 §3.11 | M |
| DOC-REQ-023 | Changes to a document are approved by the same function that approved the original, or by a designated function configured per document type | 4.2.4 (para. "changes … reviewed and approved either by the original approving function or another designated function") | ISO | M |
| DOC-REQ-024 | A new revision requires a reason for change and the list of changed sections. The revision history is generated from the revision records, never typed | 4.2.4(c) | App D #3, #4 | M |
| DOC-REQ-025 | Users can compare two revisions section by section | 4.2.4(c) | *(assumption)* supports reviewers | S |
| DOC-REQ-026 | A revision cannot be approved without an effective date. The effective date may be in the future; the revision becomes Effective automatically on that date, if the effectivity gate passes | 4.2.4(a)(d) | App D #3 | M |
| DOC-REQ-027 | Effectivity gate `doc.revision.make_effective`: if the tenant enables it, required training (PEO) must be complete before the revision becomes Effective. The mode (block / record only / off) and the order of training vs effective date are tenant settings | 4.2.4(d), 6.2 | QM p47; Q-040 | M |
| DOC-REQ-028 | When a revision becomes Effective, the previous Effective revision becomes Superseded in the same transaction. At most one Effective revision per document exists (database constraint) | 4.2.4(h) | brief M-01 | M |
| DOC-REQ-029 | A document can be withdrawn (made Obsolete without replacement) through a signed transition with a reason | 4.2.4(h) | *(assumption)* | M |
| DOC-REQ-030 | Each revision records whether retraining is required. The default follows the tenant rule for change type: substantive → yes; periodic no-change → per Q-036 | 6.2 | D1B N-2 | M |

## 4. Periodic review

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-040 | The revision-due date is computed from the effective date by the document type's rule. RGI default: effective + 2 years − 1 day (Q-052) | 4.2.4(b) | D1B §1 | M |
| DOC-REQ-041 | Periodic review is its own workflow on the Effective revision, with outcome "no change" or "revision needed", signed by the reviewer(s). It is not a new document | 4.2.4(b) | CLAUDE.md | M |
| DOC-REQ-042 | For a "no change" outcome, the tenant setting decides whether (a) a new revision number is issued with the generated history entry "No change, periodic revision" (RGI current practice), or (b) the revision is kept and only the review is recorded and the due date renewed | 4.2.4(b) | Q-036 | M |
| DOC-REQ-043 | Reminders are sent before the revision-due date (default 30/15/0 days, configurable). Overdue reviews escalate to a configured role after a configurable number of days | 4.2.4(b) | brief M-01, §5 | M |
| DOC-REQ-044 | Reviews overdue at any time are visible on a dashboard and in the master document list | 4.2.4(b) | brief M-01 | M |

## 5. Availability at point of use, distribution, copies

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-050 | By default users see and open only the current Effective revision. Superseded and obsolete revisions are visible only to users with a specific permission, and are clearly marked | 4.2.4(d)(h) | ISO | M |
| DOC-REQ-051 | Each document has a distribution list (roles, departments, named users). On a new Effective revision those users are notified | 4.2.4(d) | brief M-01 (distribution log) | M |
| DOC-REQ-052 | Read acknowledgement: users on the distribution list confirm "read and understood" with a timestamp. If PEO is enabled and training is required, the PEO training record replaces the acknowledgement (Q-059) | 4.2.4(d), 6.2(d) | brief M-01 | S |
| DOC-REQ-053 | Optional printed controlled copies: issue register with copy number, issued to/by/on, and retrieval record when the revision is superseded. Printed controlled copies carry the copy number | 4.2.4(d)(h) | SOP header "Copy:" field; QM p49 | S |
| DOC-REQ-054 | Every PDF printed or downloaded outside the controlled-copy process is stamped "Uncontrolled when printed" with print date/time and user | 4.2.4(h) | *(assumption)* common practice | M |

## 6. Rendering and legibility

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-060 | Structured revisions render to PDF in the tenant layout. RGI: header block (SOP no., revision, effective date, revision-due date, page x of y, copy no.); sections 1–14; signature block (Prepared / Checked / Approved, with name, date, meaning); footer with template form number and the tenant's confidentiality note | 4.2.4(e) | D1B §1, §4.1 | M |
| DOC-REQ-061 | The approved PDF of each revision is stored with its SHA-256 hash and is the copy shown to users. Re-rendering is never silent | 4.2.4(e)(g) | ARCHITECTURE §11 | M |
| DOC-REQ-062 | Superseded and obsolete PDFs are watermarked SUPERSEDED / OBSOLETE when displayed or printed | 4.2.4(h) | brief M-01 | M |

## 7. External documents, form templates, QMS scope, device file

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-070 | Register of external-origin documents (e.g. ISO 11607-1/-2, EN 868-5, ISO 11140-1 from QM §2.3): identifier, title, edition/year, source, owner, distribution, date last checked for a newer edition, next check due | 4.2.4(f) | D1 §2 | M |
| DOC-REQ-071 | Form templates are controlled documents: their field schema is versioned with the form revision. Only the Effective version can be used for new records, through the `ControlledTemplateProvider` port | 4.2.4, 4.2.5 | D2 change #5; PLUGIN_CONTRACT §5 | M |
| DOC-REQ-072 | QMS scope register: scope statement, regulatory roles per jurisdiction (manufacturer, importer, authorized representative…), and each ISO clause marked applicable / not applicable with justification, linked to the Quality Manual revision | 4.1.1, 4.2.2(a) | D1 §2, C-12; Q-009, Q-010, Q-016 | S |
| DOC-REQ-073 | Medical device file index per product family, organised by 4.2.3 a–f: links to documents and records with completeness status per heading | 4.2.3 | D2 change #6 | L |

## 8. Records retention administration

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-080 | Tenant admins with QA permission maintain retention classes (record/document type, anchor such as approval date, release date or device lifetime, period). Changes are signed and audited. The kernel retention engine applies them | 4.2.4, 4.2.5 | D1 §3.9; Q-008, Q-028 | M |
| DOC-REQ-081 | Superseded and obsolete revisions are kept at least until their computed retain-until date. Deletion before that date is impossible. Disposition after it requires a signed disposition record | 4.2.4 (obsolete copy retention), 4.2.5 | ISO; QM p50 | M |

## 9. Registers, search, permissions, events, migration

| ID | Requirement | ISO | Source | Pri |
|---|---|---|---|---|
| DOC-REQ-090 | Master Document List: live register (doc no., title, type, department, revision, status, effective date, next review due, owner), filterable and exportable to PDF and Excel | 4.2.4(c) | brief M-01 | M |
| DOC-REQ-091 | Full-text search over Effective documents of the user's tenant (title, number, section text) | 4.2.4(d)(e) | ARCHITECTURE §2 | M |
| DOC-REQ-092 | Permissions per document type and department: create/author, check, approve, view superseded, administer. Defaults come from the tenant template | 5.5.1, 4.2.4 | Q-007 | M |
| DOC-REQ-093 | Every create, edit, transition, signature, print/download and configuration change on DOC data is in the kernel audit trail. Each document has an audit view and export | 4.2.4, 4.2.5 | ARCHITECTURE §7 | M |
| DOC-REQ-094 | Events published: `doc.revision.effective`, `doc.revision.superseded`, `doc.revision.obsoleted`, `doc.periodic_review.due`, `doc.periodic_review.completed` (schemas in the plan) | — | PLUGIN_CONTRACT §4 | M |
| DOC-REQ-095 | Document ownership can be reassigned (e.g. when a user leaves). Open tasks are reassigned with the change audited; past signatures are never altered | 4.2.4 | C1 template edge cases | M |
| DOC-REQ-096 | Legacy import: existing documents can be imported with their revision history as recorded (marked "migrated"), the signed legacy copy attached, and the current revision set Effective by a signed migration record. How legacy approval is evidenced follows Q-047 | 4.2.4, 4.2.5 | D1B N-1 | M |
| DOC-REQ-097 | Data quality checks on import: missing effective date, duplicate number/revision, missing annexure targets and header/history mismatches are reported, and must be resolved or accepted with a reason | 4.2.4 | App D #1, #3, #6 | M |
| DOC-REQ-098 | "My tasks": each user sees the revisions waiting for an action they may perform (prepare/submit their drafts, check, approve), excluding those segregation of duties forbids them to act on, oldest first | 5.5.1; brief §5 (role-based dashboards) | Reviews of leading eQMS products (task-first dashboards) | S |
| DOC-REQ-099 | When a revision is approved, `doc.revision.approved` is published with the facts other modules need (document, number, revision, type, department, change type, training required, effective date), before it becomes effective, so training can be assigned before the effective date | 6.2, 4.2.4 | QM p47; Q-040 | M |
| DOC-REQ-100 | Each successful revision action notifies the people concerned, in the app and by e-mail: submit → everyone who may check (not the preparers); check → everyone who may approve (not preparers or checkers); approve → preparer and checker (with the effective date); return / reject / withdraw → preparer. Never the person who acted, never disabled users; titles carry document number and revision only | 5.5.3, 4.2.4; user request 2026-12-01 | M |

## 10. Out of scope for DOC

- Training assignment and assessment (PEO).
- Change control beyond document revision (MGT).
- Storage engine for records, retention engine, e-signature, audit and workflow engines (kernel).
- Supplier agreements as records (SUP; DOC only controls their templates).

## 11. Open questions affecting DOC

Q-007 (departments, approvers per type) · Q-027 (SOP list) · Q-032 (electronic obsolete copies) · Q-033 (QM revision) · Q-036 (no-change revision) · Q-040 (training vs effective date) · Q-047 (legacy signatures) · Q-052 (review rule) · Q-056 (e-signature policy) · **Q-058** (printed controlled copies after go-live) · **Q-059** (read acknowledgement in addition to training).
