# DOC — Document & Records Control: Plan

**Requirements:** [docs/requirements/DOC.md](../requirements/DOC.md) · **Status:** Draft for review, 2026-11-30. Not approved.
**Depends on:** the kernel (auth, tenancy/RLS, audit, e-signature, workflow engine, numbering, file store, form engine, PDF renderer, scheduler, event outbox). The kernel needs its own requirements and plan **before** DOC tasks start (next in deliverable 4).
Structure follows Part C1 of the kit.

## 1. Scope and non-scope

- **In scope:**
  - Controlled documents of every type: structured (template sections) and file-based.
  - Numbering, revisions, the 3-step approval, effectivity (with the optional training gate), periodic review.
  - Point-of-use access, distribution and acknowledgement, optional printed controlled copies.
  - PDF rendering and watermarks.
  - Registers: external-origin documents, form templates (the `ControlledTemplateProvider` port), QMS scope register (S), device file index (L).
  - Administration of retention classes, master document list, legacy import.
- **Not in scope:** training (PEO); change control (MGT); storage/retention/audit/signature/workflow engines (kernel); records of other plugins.

## 2. Requirements table

All IDs are in [requirements/DOC.md](../requirements/DOC.md). Test approach per group:

| Group | IDs | Test approach |
|---|---|---|
| Types & numbering | 001–005 | Unit (scheme formatter); DB constraint tests; concurrency test (two parallel creates → distinct numbers, no gap) |
| Authoring | 010–016 | Unit (section schema validation); API tests (NA sections, required sections, link validation); optimistic-lock test |
| Review/approval/effectivity | 020–030 | Workflow tests per transition (role, SoD, signature, gate); time-travel test for future effective date; constraint test "one Effective" |
| Periodic review | 040–044 | Unit (due-date rule incl. leap years: eff 29/02/2028 → due 28/02/2030); workflow tests for both no-change modes; due-scan idempotency test |
| Point of use / copies | 050–054 | Permission tests; PDF stamp tests (text present in rendered PDF) |
| Rendering | 060–062 | Snapshot of rendered layout (structure-level, not pixel); hash stored = hash of served file |
| Registers | 070–073, 090–091 | API + export tests (PDF/XLSX content); search isolation test |
| Retention | 080–081 | Retention computation unit tests; deletion attempt blocked (DB + API) |
| Permissions/audit/events | 092–095 | Permission matrix tests; audit assertion helper on every mutating test; event schema contract tests |
| Migration | 096–097 | Import of the RGI fixture set incl. negative fixtures (D1B §6) |

## 3. Entities and fields (schema `doc`)

| Entity | Key fields | Owner / editors |
|---|---|---|
| `document_type` | tenant_id, code, name, numbering_scheme_key, authoring_mode, template_id, workflow_key, review_rule, retention_class_key, approver_roles, sod_relaxed (bool, audited) | Tenant admin (QA) |
| `doc_template` / `doc_template_section` | key, number, heading, content_type, required, allow_na, order | Tenant admin; versioned |
| `document` | tenant_id, id, doc_number, type_id, title, department_id, owner_user_id, status (active/withdrawn), created_at | Author creates; owner editable by doc admin |
| `revision` | document_id, revision_no, status, workflow_version, change_type (new/substantive/periodic_no_change/migrated), reason, changed_sections[], effective_date, revision_due_date, training_required, pdf_file_id, pdf_sha256, prepared/checked/approved signature ids, retain_until, lock_version | Author while Draft; system after Approved (immutable) |
| `section_content` | revision_id, section_key, content jsonb, not_applicable | Author while Draft |
| `doc_link` | revision_id, link_type (annexure/reference/cross_ref), target_document_id / target_form_id, target_revision_rule | Author while Draft |
| `form_template` / `form_template_version` | parent_document_id, form_seq, form_number (computed), schema jsonb (Zod-compatible JSON Schema), layout, status | Author; controlled like a revision |
| `periodic_review` | revision_id, due_date, outcome, reviewer signatures, resulting_revision_id | Reviewer |
| `distribution` / `acknowledgement` | document_id, target (role/dept/user); revision_id, user_id, acknowledged_at | Doc owner / users |
| `issued_copy` | revision_id, copy_no, issued_to, issued_by/at, retrieved_at | Doc controller (feature flag) |
| `external_document` | identifier, title, edition, source, owner, distribution, last_checked, next_check_due | QA |
| `qms_scope` (S) / `mdf_index` (L) | clause, applicable, justification, qm_revision_id; product_family_id, heading a–f, linked refs | QA / RA |

Retention classes and numbering sequences are kernel tables; DOC administers them through kernel services.

## 4. Workflows (default definitions, tenant-editable)

```mermaid
stateDiagram-v2
  [*] --> Draft: create (author)
  Draft --> InReview: submit — e-sign "Prepared"
  InReview --> Draft: return with comments (checker)
  InReview --> PendingApproval: e-sign "Checked — reviewed for adequacy" (checker ≠ preparer)
  PendingApproval --> Draft: reject with reason
  PendingApproval --> Approved: e-sign "Approved for issue" (approver ≠ preparer, ≠ checker; role per type)
  Approved --> Effective: effective date reached AND gate doc.revision.make_effective
  Effective --> Superseded: next revision becomes Effective (same transaction)
  Effective --> Obsolete: withdraw — e-sign + reason
  Superseded --> [*]
  Obsolete --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> Due: due-scan (revision_due_date − reminder window)
  Due --> InReview: reviewer starts
  InReview --> NoChange: e-sign "Reviewed — no change required"
  InReview --> RevisionNeeded: e-sign "Reviewed — revision required"
  NoChange --> [*]: mode A → new revision (generated history line) through approval; mode B → due date renewed (Q-036)
  RevisionNeeded --> [*]: opens a Draft revision
  Due --> Overdue: due date passed
  Overdue --> InReview
```

The signature meanings are RGI defaults pending Q-056. SoD rules follow ARCHITECTURE §8.2. Escalation: overdue review → owner's manager role after the configured days.

## 5. Interlocks

| Gate | Provided / consumed | Failure behaviour |
|---|---|---|
| `doc.revision.make_effective` | **Consumed** by DOC (Approved → Effective). Checks registered by PEO (`user_trained_on`) | Tenant mode: `enforce` (stay Approved, notify owner with the list of untrained users); `record_only` (become Effective, record the gap); `off` |
| Link validity (internal check) | DOC | Approval is blocked if a linked target does not exist |
| Form template use | DOC provides `ControlledTemplateProvider` | Only an Effective template version is returned; otherwise an error |

## 6. Events

| Event (v1) | Payload |
|---|---|
| `doc.revision.effective` | documentId, docNumber, revisionId, revisionNo, documentTypeCode, departmentId, changeType, trainingRequired, effectiveDate, previousRevisionId |
| `doc.revision.superseded` | documentId, revisionId, supersededByRevisionId |
| `doc.revision.obsoleted` | documentId, revisionId, reason |
| `doc.periodic_review.due` | documentId, revisionId, dueDate, ownerUserId |
| `doc.periodic_review.completed` | documentId, revisionId, outcome, newRevisionId? |

Subscribed: `kernel.user.role_changed` (recompute distribution notifications); `peo.training.completed` (re-evaluate pending effectivity when the gate mode is `enforce`).

## 7. Permissions and SoD

| Permission | Default holders (RGI template, Q-007) |
|---|---|
| `doc.document.create` / `doc.revision.author` | Any department user for their department's types |
| `doc.revision.check` | Department head / QA (per type) |
| `doc.revision.approve` | QA head (SOP), Managing Director (Quality Manual, QM p47) |
| `doc.revision.view_superseded` | QA, auditors |
| `doc.admin` (types, templates, retention, external register) | QA document controller |
| `doc.copy.issue` | QA document controller (feature flag) |

SoD: preparer ≠ checker ≠ approver; reviewer of a periodic review ≠ … (no rule in sources; none enforced by default).

## 8. Screens and reports

| Screen / report | Record produced | Export |
|---|---|---|
| Document list (master document list) | — | PDF, Excel |
| Document detail (revisions, history, links, distribution, audit) | — | Audit PDF/CSV |
| Section editor (structured) / upload (file-based) | Draft revision | — |
| Review & sign panel (diff, comments, signature dialog) | Signatures, transitions | — |
| Periodic review task | Periodic review record | PDF |
| Rendered revision viewer (watermarks) | — | PDF (stamped) |
| External documents register | — | PDF, Excel |
| Form template designer (schema + layout) | Form template version | — |
| Admin: types, templates, numbering, retention classes | Config versions (audited) | — |
| Legacy import wizard + data-quality report | Migrated revisions, report | PDF |

## 9. Notifications, schedules, escalations

| Trigger | Recipient | Timing (configurable) |
|---|---|---|
| Task assigned (check, approve, review) | Assignee | Immediately |
| Task overdue | Assignee, then escalation role | After N days (tenant setting) |
| Periodic review due | Owner | 30/15/0 days before due (brief default) |
| New Effective revision | Distribution list | On effectivity |
| Effectivity blocked by training gate | Owner, QA | Daily digest |
| External document check due | Owner | 30 days before |

All from the kernel due-scan and notifier (ARCHITECTURE §3). E-mails contain only title + link.

## 10. Edge cases and failure modes

| Case | Handling |
|---|---|
| Two users edit the same draft | Optimistic lock; second save rejected with diff (DOC-REQ-014) |
| Approver leaves the company before signing | Task reassigned by doc admin (audited); past signatures untouched (DOC-REQ-095) |
| Effective date in the past at approval | Rejected; must be today or later *(assumption; confirm with HoQ in plan review)* |
| Revision approved, but gate blocks effectivity for weeks | Stays Approved; previous revision remains Effective; dashboard shows the blocker |
| A form template is superseded while records using it are open | Open records keep their template version; new records use the new one |
| A linked document is withdrawn | Linking revisions get a warning; the next periodic review flags the broken link |
| Retroactive correction of an Effective revision | Not allowed: create a new revision with a reason (CLAUDE.md rule 6) |
| Due-scan runs twice or misses a run | Idempotent keys; next run catches up |
| Duplicate import (same number/revision) | Rejected and listed in the data-quality report (DOC-REQ-004/097) |
| Tenant changes the review rule | Applies to revisions made Effective after the change; existing due dates kept unless recalculated by an explicit, audited action |

## 11. Test plan

- **Unit:** numbering formatter, due-date rule, section schema validation, link validator, form number derivation, retention computation.
- **Workflow:** every transition in §4 with allowed role, disallowed role, SoD violation, missing signature, gate pass/fail/absent, and the audit-event assertion (`expectAudited(record, action)` helper from the kernel test kit).
- **Permission:** matrix test generated from §7.
- **Isolation:** the kernel's generic tenant tests include every `doc` table; plus search and export isolation.
- **Contract:** event schemas; `ControlledTemplateProvider` shared port suite; replay of `peo.training.completed`.
- **Fixtures:** the RGI set (SCM-001…008 with histories) and the negative fixtures (two SCM-002 Rev 02, SCM-001 without effective date, the SCM-003 → F01-01 link), plus synthetic Tenant B with another numbering scheme.
- Every test is tagged `@req("DOC-REQ-…")`; the RTM generator fails CI if an M-priority requirement has no test.
- Coverage: 100% lines, branches, functions and statements for the DOC package (CI gate, CLAUDE.md). Each task's definition of done includes it.

## 12. Task breakdown (one Claude Code session each; kernel must exist first)

| # | Task | Definition of done |
|---|---|---|
| D-1 | Plugin skeleton: manifest, schema `doc`, migrations for `document_type`, `document`, `revision` with RLS + constraints | Manifest validates; isolation + schema-guard tests pass for new tables |
| D-2 | Document types & numbering (REQ-001–005) | Unit + concurrency tests green; RGI and Tenant B schemes work |
| D-3 | Templates & structured sections, NA handling (REQ-010–012) | Section validation tests green |
| D-4 | File-based documents + uploads (REQ-013) | Signed-URL upload, hash stored, preview PDF |
| D-5 | Draft editing, optimistic lock, links (REQ-014, 015) | Tests green |
| D-6 | Revision workflow definition + e-signatures + SoD (REQ-020–024, 029) | All transition tests incl. audit assertions |
| D-7 | Effectivity, supersede, gate integration, retraining flag (REQ-026–028, 030) | Time-travel and gate-mode tests |
| D-8 | PDF rendering in tenant layout + watermarks + uncontrolled stamp (REQ-054, 060–062) | Rendered PDF contains required header/sign-off text; hash matches |
| D-9 | Periodic review workflow + due-scan + reminders/escalation (REQ-040–044) | Both no-change modes tested; idempotent scan |
| D-10 | Point of use, distribution, notifications (REQ-050, 051) | Permission + notification tests |
| D-11 | Master document list, search, exports (REQ-090, 091) | Export content tests; search isolation |
| D-12 | External documents register (REQ-070) | CRUD + reminder tests |
| D-13 | Form templates + `ControlledTemplateProvider` (REQ-071, 003) | Port contract suite green |
| D-14 | Retention administration + obsolete retention (REQ-080, 081) | Deletion blocked; disposition record flow |
| D-15 | Ownership reassignment, permissions matrix, audit views (REQ-092, 093, 095) | Matrix test generated and green |
| D-16 | Events (REQ-094) | Contract tests; PEO can subscribe (stub) |
| D-17 | Legacy import + data-quality report + RGI fixtures (REQ-096, 097) | RGI fixture imports; negative fixtures rejected with reasons |
| D-18 | S-priority: read acknowledgement, controlled copies, diff view, .docx assist, QMS scope register (REQ-016, 025, 052, 053, 072) | Per requirement |
| D-19 | Docs: update requirement statuses, RTM, CHANGELOG | RTM shows every M requirement with a passing test |

## 13. Open questions for Quality / Regulatory

Existing: Q-007, Q-027, Q-032, Q-033, Q-036, Q-040, Q-047, Q-052, Q-056. New:
- **Q-058:** After go-live, will printed controlled copies still be issued (the SOP header "Copy:" field, QM p49 "CONTROLLED COPY" stamp), or will all use be on-screen?
- **Q-059:** Is a "read and understood" acknowledgement needed for documents that do not require formal training?
- Plan-level confirmation: may an effective date be set in the past at approval (§10, assumed "no")?
