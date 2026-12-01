# `@qms/doc` API reference (Document & Records Control)

Exported from `packages/plugins/doc/src/index.ts`. All functions except the two jobs run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/DOC.md](../requirements/DOC.md). A test fails if an export is missing from this page.

## Setup

### `docManifest`
The validated plugin manifest: id `doc`, permissions `doc.admin`, `doc.document.create`, `doc.revision.author`,
`doc.revision.check`, `doc.revision.approve`, `doc.revision.review`; workflow `doc.revision`; events
`doc.revision.approved / effective / superseded / obsoleted`, `doc.periodic_review.completed`; consumes the gate
`doc.revision.make_effective`.

### `installDoc`
`installDoc(client, { periodicNoChangeRequiresTraining }): Promise<void>` — needs `doc.admin`. Publishes the revision
workflow, enables DOC for the tenant and stores settings. `periodicNoChangeRequiresTraining` has **no default**
(open question Q-036 for each tenant).

### `DOC_REVISION_WORKFLOW`
Default workflow definition: Draft → (submit, "Prepared") In review → (check, "Checked — reviewed for adequacy",
checker ≠ preparer) Pending approval → (approve, "Approved for issue", approver ≠ preparer and checker) Approved;
plus return, reject (reason required) and withdraw (reason + signature). Tenants can publish their own version.

### `defineDocTemplate`
`defineDocTemplate(client, { key, sections[] }): Promise<version>` — needs `doc.admin`. Each section:
`{ key, number, heading, contentType: "text" | "list" | "procedure", required, allowNa }`. Versioned. · DOC-REQ-010

### `defineDocumentType`
`defineDocumentType(client, { code, name, numberingScheme, usesDepartment, authoringMode, templateKey?, reviewIntervalMonths, reviewOffsetDays? })`
— needs `doc.admin`. Structured types need a template. RGI example: SOP, scheme `sop`, 24 months − 1 day.
· DOC-REQ-001, 040

## Documents and revisions

### `createDocument`
`createDocument(client, { typeCode, title, department? }): Promise<{ documentId, docNumber, revisionId }>` — needs
`doc.document.create`. Number from the type's scheme (department token when the type uses one); creates revision 00
as a draft with its workflow; the creator becomes owner. Audited. · DOC-REQ-002, 004, 005

### `startRevision`
`startRevision(client, { documentId, changeType: "substantive" | "periodic_no_change", reason, changedSections? }): Promise<{ revisionId, revisionNo }>`
— needs `doc.revision.author`. Reason required; only from an effective revision and when no revision is open; copies
sections and links; sets the retraining flag. Audited. · DOC-REQ-024, 030

### `getRevision`
`getRevision(client, revisionId, forUpdate = false): Promise<RevisionView>` — revision with document, type, template,
sections and links. Throws `unknown revision`.

### `revisionSignedContent`
`revisionSignedContent(client, revisionId)` — the content all signatures on the revision are bound to (number,
revision, title, type, sections, links). · DOC-REQ-021

### `revisionHistory`
`revisionHistory(client, documentId)` — generated history of effective/superseded/obsolete revisions ("New issuance"
for revision 00). · DOC-REQ-024

## Editing a draft

### `saveSection`
`saveSection(client, { revisionId, sectionKey, content? | notApplicable: true, expectedLockVersion }): Promise<newLockVersion>`
— needs `doc.revision.author`; drafts of structured documents only (also enforced by a database trigger). Content is
checked against the section type; procedure steps need unique numbers like `7.1.1`; "Not applicable" only where the
template allows it. A stale `expectedLockVersion` is refused. Audited. · DOC-REQ-010…012, 014

### `setRevisionLinks`
`setRevisionLinks(client, { revisionId, links: [{ type: "annexure" | "reference" | "cross_reference", targetDocumentId }] })`
— replaces the draft's links; targets must exist. Audited. · DOC-REQ-015

### `linkWarnings`
`linkWarnings(client, revisionId): Promise<string[]>` — e.g. `annexure RGI-SOP-SCM-003 is withdrawn`. · DOC-REQ-015

## Approval and effectivity

### `actOnRevision`
`actOnRevision(client, { gates, verifier }, { revisionId, action, reason?, signature?, effectiveDate? }): Promise<RevisionActionResult>`

Actions `submit | return | check | reject | approve | withdraw`. DOC checks first (closed revision; all required
sections before submit; effective date today or later for approve), then runs the kernel
[`transition`](kernel.md#transition) with the signature bound to the revision content. Approve stores the effective
and revision-due dates and activates at once if the date is today. Withdraw makes an effective revision obsolete.
Refusals: `{ ok: false, code, message, missing? }`. · DOC-REQ-011, 020…029, 040

```ts
await actOnRevision(c, { gates, verifier }, { revisionId, action: "approve", signature: { credentials: { password } }, effectiveDate: "2026-12-01" });
```
After a successful action it notifies the next actors or the preparer (in-app; e-mail through the kernel
Notifier): see DOC-REQ-100.

### `activateDueRevisions`
`activateDueRevisions(pool, tenantId, { gates }, { today? }): Promise<{ activated, blocked }>` — daily job: makes
approved revisions effective when their date has come and the `doc.revision.make_effective` gate passes;
supersedes the previous revision and publishes events. · DOC-REQ-026…028

### `computeRevisionDueDate`
`computeRevisionDueDate(effectiveDate, months, offsetDays): "YYYY-MM-DD"` — e.g. `("2026-01-02", 24, 1)` →
`"2028-01-01"`. · DOC-REQ-040

## Periodic review

### `configurePeriodicReview`
`configurePeriodicReview(client, { noChangeMode: "new_revision" | "renew_due_date", reminderDays[], escalateAfterDays?, escalateToPermission? })`
— needs `doc.admin`; DOC must be installed. Decides how a "no change" review is handled (Q-036): a new revision
("No change, periodic revision", approved like any revision; RGI practice) or a renewed due date on the same revision.
Reminder offsets and optional escalation apply to the review due items. Audited. · DOC-REQ-042, 043

### `completePeriodicReview`
`completePeriodicReview(client, verifier, { revisionId, outcome: "no_change" | "revision_needed", comment?, credentials }): Promise<PeriodicReviewResult>`
— needs `doc.revision.review`. Signs "Reviewed — no change required" or "Reviewed — revision required" bound to the
revision content, closes the review due item, then opens the next draft or renews the due date per the tenant setting.
"revision_needed" requires a comment (it becomes the draft's reason). Refusals: `not_effective`, `comment_required`,
`signature_rejected`; throws while periodic review is not configured. Records a permanent review, audits, publishes
`doc.periodic_review.completed`. Review items are scheduled automatically when a revision becomes effective and
cancelled when it is superseded or withdrawn. · DOC-REQ-041…043

## Access and ownership

### `viewRevision`
`viewRevision(client, revisionId): Promise<RevisionView>` — opens a revision for the signed-in user. The effective
revision: everyone in the tenant. Revisions in the approval workflow (draft … approved): people who may author, check
or approve that document. Superseded, obsolete and withdrawn revisions: only with `doc.revision.view_superseded`. All
checks respect role scopes. Used by the document page and PDF downloads. · DOC-REQ-050

### `setRoleScope`
`setRoleScope(client, { roleKey, scopes: [{ typeCode | "*", department | "*" }] })` — needs `doc.admin`. Limits the
DOC permissions of a role to document types and departments; an empty list makes the role apply to all documents
again. Scopes are enforced when creating and editing documents, on workflow actions (refusal `permission_denied`), in
"My tasks", periodic reviews, approval-request notifications and when opening old revisions. Audited. · DOC-REQ-092

### `reassignOwner`
`reassignOwner(client, { documentId, newOwnerUserId, reason })` — needs `doc.admin`. Hands a document to another active
user (e.g. when the owner leaves); the open periodic review follows the document; signatures and history are not
touched. Audited with before/after and reason. · DOC-REQ-095

## File-based documents

### `attachRevisionFile`
`attachRevisionFile(client, store, { revisionId, fileName, contentType, bytes }): Promise<{ fileId, sha256 }>` — needs
`doc.revision.author` for the document. Attaches (or replaces) the PDF of a **draft** revision of a file-based document
type (drawings, external documents, legacy scans); stored through [`storeGeneratedFile`](kernel.md#storegeneratedfile)
with its SHA-256. Only PDF (checked by content), at most 20 MB. Submitting a file-based draft needs a file; the
e-signatures bind to its hash (`fileSha256` in the signed content); on approval the file becomes the stored approved
copy and is handed out stamped like rendered SOPs; a new revision starts from the current file. Audited. · DOC-REQ-013

### `MAX_DOCUMENT_FILE_BYTES`
`20 * 1024 * 1024` — the largest file accepted. · DOC-REQ-013

## Audit trail and QMS scope

### `documentAuditTrail`
`documentAuditTrail(client, documentId): Promise<AuditEntry[]>` — needs `doc.admin`. Every audit event of one document,
oldest first: the document, its revisions, workflow steps, e-signatures and files (`seq`, `at`, `actorName`,
`action`, `recordType`, `recordId`, `recordVersion`, `reason`, `after`). Read from the kernel's hash-chained trail. · DOC-REQ-093

### `setQmsScope`
`setQmsScope(client, verifier, { statement, roles: [{ jurisdiction, role }], clauses: [{ clause, applicable, justification? }], qualityManualDocumentId?, reason, credentials }): Promise<version>`
— needs `doc.admin` and an e-signature ("QMS scope approved"). Excluded clauses need a justification and must be in
clauses 6, 7 or 8 (ISO 13485 4.2.2 a); clauses are listed once. Every version is kept. Audited. · DOC-REQ-072

### `getQmsScope`
`getQmsScope(client): Promise<QmsScope | null>` — the current scope with the Quality Manual's number, reason and signer. · DOC-REQ-072

## Importing existing documents

### `parseSopDocx`
`parseSopDocx(bytes, templateSections): ParsedSop` — reads a Word (.docx) SOP in the company template: header fields
(SOP no., revision no., effective and revision-due dates in dd/mm/yyyy, title), sections matched to the template
headings (ignoring case, punctuation and plural "s"; "NA" = not applicable; numbered procedure steps; list items), the
revision-history table, and `unmatched` text for the author to place. Throws for files that are not .docx. · DOC-REQ-016

### `importDocxIntoDraft`
`importDocxIntoDraft(client, { revisionId, bytes })` — needs `doc.revision.author` for the document. Fills a draft's
sections from a Word SOP for the author to check before review; returns `filled`, `skipped` (with the reason, e.g. "NA"
where the template does not allow it) and `unmatched`. · DOC-REQ-016

### `checkLegacyImport`
`checkLegacyImport(client, proposal, { hasSignedCopy }): ImportIssue[]` — data quality checks before a legacy import:
`missing_effective_date`, `duplicate_number` (blocking), `duplicate_revision`, `history_mismatch` (last history entry
vs header), `missing_annexure` (forms named in Annexures that are not in the system), `missing_sections`,
`no_signed_copy` (Q-047). · DOC-REQ-097

### `importLegacyDocument`
`importLegacyDocument(client, verifier, store, { typeCode, department?, title, docNumber, current, history, sections, legacyCopy?, acceptedIssues, reason, credentials })`
— needs `doc.admin` and an e-signature ("Migrated — legacy approval evidence verified"). Every non-blocking issue must
be accepted with a reason; blocking ones refuse. Creates the document with its own number, earlier revisions as
"migrated" superseded revisions, and the current revision effective (workflow started in "approved", KER-REQ-162;
training not required) with the signed legacy copy as its approved PDF. Keeps a permanent import record (accepted
issues, reason, legacy file, signature); schedules the periodic review; audited. New documents never reuse an imported
number. · DOC-REQ-096

## Retention

### `setRetentionClass`
`setRetentionClass(client, verifier, { typeCode, anchor: "effective" | "superseded", periodYears, reason, credentials })`
— needs `doc.admin` and an e-signature ("Retention rule approved", with the reason). Keep each revision of the type
`periodYears` after its effective date or after it stopped being current. Versions are kept (never edited); every
revision that is no longer current is recomputed. Audited. · DOC-REQ-080

### `retentionClasses`
`retentionClasses(client)` — the current rule (latest version) of each document type, with who set it and why. · DOC-REQ-080

### `listRetention`
`listRetention(client)` — needs `doc.admin`. Revisions no longer current and not disposed, with `endedOn`,
`retainUntil` (null = no rule yet, kept indefinitely) and `dueForDisposition`; earliest date first. · DOC-REQ-081

### `disposeRevision`
`disposeRevision(client, verifier, { revisionId, reason, credentials })` — needs `doc.admin`. Only after the
keep-until date, with an e-signature ("Disposed") and a permanent disposition record. The revision is **never
deleted** (a database trigger refuses any DELETE): it is marked disposed and can no longer be opened; history and audit
trail remain. Refuses current revisions, revisions without a rule, and revisions still within their period. · DOC-REQ-081

When a revision is superseded, made obsolete or withdrawn, the date it stopped being current is recorded and its
keep-until date is computed from the type's rule.

## Forms

### `listForms`
`listForms(client, documentId)` — the form templates of a document, by number. Forms are documents of a type defined
with `formNumbering: true` ([`defineDocumentType`](#definedocumenttype)) and created with
`createDocument(c, { typeCode, title, parentDocumentId })`: they take the number `<parent no.>-Fnn` (next free nn, in
order) and the parent's department; a form cannot own forms; other types refuse a parent. `RevisionView.displayNumber`
adds the revision computed by the system (e.g. `RGI-SOP-SCM-007-F01-00`). · DOC-REQ-003

## External documents register

### `registerExternalDocument`
`registerExternalDocument(client, { identifier, title, edition, source, ownerUserId, distribution, checkIntervalMonths, lastChecked }): Promise<id>`
— needs `doc.admin`. A standard or regulation the QMS relies on (e.g. ISO 11607-1, EN 868-5). Identifiers are unique;
the owner must be active. Schedules a reminder to the owner ("Check … for a newer edition") on
`lastChecked + checkIntervalMonths`. Audited. · DOC-REQ-070

### `recordExternalCheck`
`recordExternalCheck(client, { externalId, checkedOn, outcome: "current" | "newer_edition", newEdition?, note? })` — the
owner or a document controller. Logs the check permanently; a newer edition updates the register; the next check date
and reminder move. Refused for withdrawn entries. Audited. · DOC-REQ-070

### `withdrawExternalDocument`
`withdrawExternalDocument(client, { externalId, reason })` — needs `doc.admin`; stops the reminders. Audited. · DOC-REQ-070

### `listExternalDocuments`
`listExternalDocuments(client): Promise<ExternalDocument[]>` — the register with owner name, last check, next check
due and `overdue`; active entries first. · DOC-REQ-070

## Search and comparison

### `searchDocuments`
`searchDocuments(client, query, { limit = 25 }?): Promise<SearchHit[]>` — full-text search (PostgreSQL, web-search
syntax: words AND-ed, "quoted phrases", -excluded) over the **effective** revisions: document number, title and all
section text. Returns revision, number, title, revision no. and a snippet with matches in [brackets], best first.
Drafts and other tenants are never found. · DOC-REQ-091

### `compareRevisions`
`compareRevisions(client, fromRevisionId, toRevisionId)` — two revisions of the same document, both open to the user,
section by section in the newer template's order: `change` (`unchanged`, `changed`, `added`), text before
and after, and a line diff. · DOC-REQ-025

### `diffLines`
`diffLines(before, after)` — line diff (longest common subsequence) as `{ op: "same" | "add" | "del", text }[]`;
removed lines come before the lines that replace them. · DOC-REQ-025

## Distribution and read acknowledgement

### `setDistribution`
`setDistribution(client, { documentId, roleKeys[], userIds[] })` — document controllers, or authors of that document
type/department. Replaces the list of roles and named (active) users who receive each new effective revision.
Audited. Distribution by department follows once users carry a department in the kernel. · DOC-REQ-051

### `getDistribution`
`getDistribution(client, documentId): Promise<{ roleKeys, userIds }>` — the current list. · DOC-REQ-051

### `configureReadAcknowledgement`
`configureReadAcknowledgement(client, { mode: "off" | "all" | "when_no_training" })` — needs `doc.admin`. Q-059: until
set, people are only informed. `when_no_training`: the training record replaces the confirmation when the revision
requires training. Audited. · DOC-REQ-052

### `acknowledgeRevision`
`acknowledgeRevision(client, revisionId)` — the signed-in user confirms "read and understood" (timestamped, audited,
never changeable). Refused when there is nothing to confirm. · DOC-REQ-052

### `listMyAcknowledgements`
`listMyAcknowledgements(client, userId)` — revisions waiting for the user's confirmation, oldest first. · DOC-REQ-052

### `acknowledgementRecord`
`acknowledgementRecord(client, revisionId)` — everyone asked, with status (`pending`, `acknowledged`, `cancelled`) and
time. · DOC-REQ-052

When a revision becomes effective, everyone on the list is notified ("please read and confirm" or "for your
information"); when it is superseded or withdrawn, open requests are cancelled and confirmations kept.

## PDF (layout, stored approved copy, stamps)

### `configureLayout`
`configureLayout(client, { companyName, confidentialityNote, formNumbers: { [typeCode]: formNumber } })` — needs
`doc.admin`. Tenant data printed in the PDF header/footer (e.g. RGI: form `RGI-SOP-QA-001-F01-00`). Empty strings clear
a value; unknown type codes are refused. Audited. · DOC-REQ-060

### `renderRevisionPdf`
`renderRevisionPdf(client, revisionId): Promise<Uint8Array>` — structured revisions only. A4, @react-pdf/renderer
(ADR-0005): header on every page (company, document no., revision, effective date, revision due, page x of y, title);
template sections numbered, "Not applicable" printed; a generated "Revision history" section; Approval table
(Prepared / Checked / Approved by: name, signature meaning, date/time from the e-signatures); footer with form number,
confidentiality note and document reference. Not yet approved revisions carry "DRAFT — NOT APPROVED". · DOC-REQ-060

### `storeApprovedPdf`
`storeApprovedPdf(pool, tenantId, store, revisionId): Promise<{ fileId, sha256, created }>` — job: renders the approved
revision once and stores it with [`storeGeneratedFile`](kernel.md#storegeneratedfile); records `pdf_file_id` and
`pdf_sha256` (a database trigger forbids replacing them). Idempotent; refuses revisions that are not approved. · DOC-REQ-061

### `revisionPdfForDownload`
`revisionPdfForDownload(client, store, revisionId, { userName, at }): Promise<{ bytes, fileName }>` — same access rules
as `viewRevision`. The copy given out: the stored approved PDF read with a hash check (throws if changed or not stored yet) or a fresh draft render;
every page stamped "UNCONTROLLED WHEN PRINTED — printed <UTC time> by <user>", plus a SUPERSEDED / OBSOLETE / WITHDRAWN
watermark when applicable (pdf-lib). Audited `doc.revision.pdf_downloaded`. · DOC-REQ-054, 061, 062

## Lists and dashboard

### `listDocuments`
`listDocuments(client): Promise<MasterListEntry[]>` — master list with effective revision, review due date and open
revision. · DOC-REQ-090 (export not yet built)

### `listMyTasks`
`listMyTasks(client, userId): Promise<RevisionTask[]>` — revisions waiting for the user's action (submit, check,
approve, and periodic reviews due within 30 days or overdue), excluding what segregation of duties forbids, oldest
first. · DOC-REQ-098

### `documentStats`
`documentStats(client, { dueWithinDays }): Promise<DocumentStats>` — counts by status, reviews due soon and overdue.
· DOC-REQ-044

## Controlled form templates (DOC-REQ-071)

### `setFormSchema`
`setFormSchema(client, { revisionId, schema: FormSchemaInput })` — needs `doc.revision.author` for the document. Form
revisions only, draft only. The schema is validated by the kernel's `parseFormSchema`, included in the revision's
signed content (so approval freezes it) and copied into the next revision. Audited with before/after.

### `docTemplateProvider`
DOC's implementation of the kernel port `ControlledTemplateProvider`: `getEffectiveTemplate(client, formNumber)`
returns `{ formNumber, version: revisionNo, schema, controlled: true }` for the effective revision of that form when it
has a schema, otherwise `null`. Pass it to the kernel's `createFormRecord`.
