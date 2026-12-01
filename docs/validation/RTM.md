# Requirements Traceability Matrix

ISO clause → requirement → test → result. **Hand-maintained for now**; an RTM generator that reads `@req(...)` tags from the tests and fails CI on untested MVP requirements is planned (kernel plan).
Last run: 2026-11-30, `packages/kernel`: 19 test files, 137 tests passed, coverage 100% statements/branches/functions/lines.

| Requirement | ISO / source | Test file(s) | Result |
|---|---|---|---|
| KER-REQ-001 Pinned versions, lockfile | 4.1.6 | test/build-rules.test.ts | Pass |
| KER-REQ-002 100% coverage gate | CLAUDE.md | test/build-rules.test.ts; vitest.config.ts thresholds | Pass |
| KER-REQ-003 Import boundaries | CLAUDE.md rule 1 | test/boundaries.test.ts | Pass |
| KER-REQ-004 Every export documented in docs/api | user request; 4.1.6 | test/api-docs.test.ts (kernel, doc, auth) | Pass |
| KER-REQ-010 Tenant tables: tenant_id, forced RLS, policy | 4.2.5 | test/rls.test.ts | Pass |
| KER-REQ-011 Runtime role cannot bypass RLS / no DDL | CLAUDE.md | test/rls.test.ts | Pass |
| KER-REQ-012 withTenant (SET LOCAL, commit/rollback) | CLAUDE.md | test/with-tenant.test.ts | Pass |
| KER-REQ-013 Fail closed without tenant | CLAUDE.md | test/rls.test.ts | Pass |
| KER-REQ-014 Cross-tenant read/write isolation | CLAUDE.md | test/rls.test.ts | Pass |
| KER-REQ-020 Append only via kernel function | 4.2.4, 4.2.5 | test/audit.test.ts | Pass |
| KER-REQ-021 UPDATE/DELETE/TRUNCATE rejected for all roles | 4.2.5 | test/audit.test.ts | Pass |
| KER-REQ-022 Gap-free sequence under concurrency | 4.2.5 | test/audit.test.ts | Pass |
| KER-REQ-023 SHA-256 hash chain from genesis | CLAUDE.md | test/audit.test.ts | Pass |
| KER-REQ-024 Chain verification (content, link, gap, tail) | ARCHITECTURE §7.1 | test/audit.test.ts | Pass |
| KER-REQ-025 Event content (who/what/when/before/after/reason) | 4.2.5 | test/audit.test.ts | Pass |
| KER-REQ-030 SQL migrations in order, once, checksummed | 4.1.6 | test/migrate.test.ts | Pass |
| KER-REQ-031 Changed migration refused | 4.1.6 | test/migrate.test.ts | Pass |
| KER-REQ-032 Configuration validated at start-up | engineering | test/config.test.ts | Pass |
| KER-REQ-100 Users per tenant, e-mail unique ignoring case | 5.5.1 | test/identity.test.ts | Pass |
| KER-REQ-101 Permissions only via roles of active users | 5.5.1 | test/identity.test.ts | Pass |
| KER-REQ-102 Role changes audited and published | 5.5.1, 4.2.5 | test/identity.test.ts | Pass |
| KER-REQ-110 Numbering scheme validation | 4.2.4(e) | test/numbering.test.ts | Pass |
| KER-REQ-111 Gap-free numbers (scope, tenant, rollback, concurrency) | 4.2.4(e) | test/numbering.test.ts | Pass |
| KER-REQ-112 Zero-padded rendering | 4.2.4(e) | test/numbering.test.ts | Pass |
| KER-REQ-113 Invalid number requests fail clearly | 4.2.4(e) | test/numbering.test.ts | Pass |
| KER-REQ-120 Events commit with the state change | ADR-0003 | test/events.test.ts | Pass |
| KER-REQ-121 Event envelope | PLUGIN_CONTRACT §4 | test/events.test.ts | Pass |
| KER-REQ-122 At-most-once successful delivery (incl. overlapping runs) | PLUGIN_CONTRACT §4 | test/events.test.ts | Pass |
| KER-REQ-123 Retries and dead-letter | PLUGIN_CONTRACT §4 | test/events.test.ts | Pass |
| KER-REQ-124 Dispatch per tenant | CLAUDE.md | test/events.test.ts | Pass |
| KER-REQ-130 Gate aggregation | CLAUDE.md rule 7 | test/gates.test.ts | Pass |
| KER-REQ-131 Absent-provider modes per tenant | PLUGIN_CONTRACT §6 | test/gates.test.ts | Pass |
| KER-REQ-132 Mandatory and kernel checks always evaluated | PLUGIN_CONTRACT §6 | test/gates.test.ts | Pass |
| KER-REQ-133 Check errors fail closed | CLAUDE.md rule 7 | test/gates.test.ts | Pass |
| KER-REQ-134 Gate evaluations recorded | CLAUDE.md rule 7 | test/gates.test.ts | Pass |
| KER-REQ-140 Signing needs the active, re-verified signed-in user | 4.2.4, 4.2.5 | test/esignature.test.ts | Pass |
| KER-REQ-141 Signature content | ARCHITECTURE §7.2 | test/esignature.test.ts | Pass |
| KER-REQ-142 Rejected attempts audited | 4.2.5 | test/esignature.test.ts | Pass |
| KER-REQ-143 Signatures permanent | 4.2.5 | test/esignature.test.ts | Pass |
| KER-REQ-144 Signature binding to content | ARCHITECTURE §7.2 | test/esignature.test.ts | Pass |
| KER-REQ-145 Canonical content hash | ARCHITECTURE §7.2 | test/esignature.test.ts | Pass |
| KER-REQ-150 Workflow definitions validated, versioned, immutable, audited | CLAUDE.md rule 5 | test/workflow.test.ts | Pass |
| KER-REQ-151 Instances pinned to their definition version, one per record | ARCHITECTURE §6 | test/workflow.test.ts | Pass |
| KER-REQ-152 Allowed actions per state; final states closed | CLAUDE.md rule 6 | test/workflow.test.ts | Pass |
| KER-REQ-153 Signed-in active user with the permission | 5.5.1 | test/workflow.test.ts | Pass |
| KER-REQ-154 Segregation of duties | 5.5.1, 4.2.4(a) | test/workflow.test.ts | Pass |
| KER-REQ-155 Required reasons | 4.2.4, 4.2.5 | test/workflow.test.ts | Pass |
| KER-REQ-156 Gates block and are linked to the step | CLAUDE.md rule 7 | test/workflow.test.ts | Pass |
| KER-REQ-157 E-signature with defined meaning, bound to content | 4.2.4(a) | test/workflow.test.ts | Pass |
| KER-REQ-158 Atomic transition: state, step, audit, events | CLAUDE.md rule 4 | test/workflow.test.ts | Pass |
| KER-REQ-159 Concurrency: serialised, stale version refused | DOC-REQ-014 | test/workflow.test.ts | Pass |
| KER-REQ-160 Refusals change nothing and are audited | 4.2.5 | test/workflow.test.ts | Pass |
| KER-REQ-161 History steps permanent | 4.2.5 | test/workflow.test.ts | Pass |
| KER-REQ-170 One open due item per kind + record; reschedule replaces | brief §5 | test/due.test.ts | Pass |
| KER-REQ-171 Completing/cancelling stops reminders | brief §5 | test/due.test.ts | Pass |
| KER-REQ-172 Reminders at offsets, once each (incl. due day, catch-up) | brief M-01 | test/due.test.ts | Pass |
| KER-REQ-173 Overdue notice once | brief §5 | test/due.test.ts | Pass |
| KER-REQ-174 Escalation once to permission holders | brief §5 | test/due.test.ts | Pass |
| KER-REQ-175 Recipients: assigned user or active permission holders | 5.5.1 | test/due.test.ts | Pass |
| KER-REQ-176 Inbox + Notifier port (title and link only), retries | ARCHITECTURE §10.2 | test/due.test.ts | Pass |
| KER-REQ-177 Repeatable per-tenant due scan | ARCHITECTURE §3 | test/due.test.ts | Pass |
| KER-REQ-178 Workflow states schedule/complete due items | ARCHITECTURE §6 | test/workflow-due.test.ts | Pass |
| KER-REQ-180 Upload requests: limits, tenant path, 5-min URL | CLAUDE.md; ADR-0006 | test/files.test.ts | Pass |
| KER-REQ-181 Upload confirmation: exists, size, SHA-256, audited | 4.2.4(g), 4.2.5 | test/files.test.ts | Pass |
| KER-REQ-182 Downloads: own tenant, stored only, 5-min URL, audited | CLAUDE.md | test/files.test.ts | Pass |
| KER-REQ-183 File records not deletable by the app | 4.2.5 | test/files.test.ts | Pass |
| KER-REQ-190 Form schema validation | DOC-REQ-071 | test/forms.test.ts | Pass |
| KER-REQ-191 Form data validation, all errors at once | 4.2.5 | test/forms.test.ts | Pass |
| KER-REQ-192 Records reference controlled template version; audited | 4.2.4, 4.2.5 | test/forms.test.ts | Pass |
| KER-REQ-193 Corrections are new versions with a reason | CLAUDE.md rule 6 | test/forms.test.ts | Pass |
| KER-REQ-194 Health fields masked without permission | 4.2.5 | test/forms.test.ts | Pass |
| KER-REQ-200 Plugin manifests validated | CLAUDE.md rule 3 | test/manifest.test.ts | Pass |
| KER-REQ-201 Plugin namespaces enforced | PLUGIN_CONTRACT §1, §4 | test/manifest.test.ts | Pass |
| KER-REQ-202 Installed set consistent (ids, dependencies, migration names) | PLUGIN_CONTRACT §3 | test/manifest.test.ts | Pass |

## DOC plugin (packages/plugins/doc)

Last run: 2026-11-30, 4 test files, 34 tests passed, coverage 100% statements/branches/functions/lines.

| Requirement | ISO / source | Test file(s) | Result |
|---|---|---|---|
| DOC-REQ-001 Document types are tenant configuration | 4.2.4 | setup.test.ts | Pass |
| DOC-REQ-002 Numbers from the type's scheme, never reused | 4.2.4(e) | documents.test.ts | Pass |
| DOC-REQ-004 No duplicate numbers or revisions | 4.2.4(e) | documents.test.ts | Pass |
| DOC-REQ-005 Department tokens in numbers | 4.2.4(e) | documents.test.ts | Pass |
| DOC-REQ-010 Structured sections from the template | 4.2.4(e) | sections.test.ts, setup.test.ts | Pass |
| DOC-REQ-011 Explicit Not applicable; completeness before submit | 4.2.4(a) | sections.test.ts, lifecycle.test.ts | Pass |
| DOC-REQ-012 Stable procedure step numbers | 4.2.4(c) | sections.test.ts | Pass |
| DOC-REQ-014 One draft, optimistic locking, draft-only edits | 4.2.4(c) | sections.test.ts, lifecycle.test.ts | Pass |
| DOC-REQ-015 Links to documents; withdrawn-target warnings | 4.2.4(c) | sections.test.ts | Pass |
| DOC-REQ-020 Lifecycle on the workflow definition | 4.2.4(a)(b) | lifecycle.test.ts | Pass |
| DOC-REQ-021 Signature meanings bound to revision content | 4.2.4(a) | lifecycle.test.ts | Pass |
| DOC-REQ-022 Preparer, checker, approver different | 4.2.4(a), 5.5.1 | lifecycle.test.ts | Pass |
| DOC-REQ-024 Reason for new revisions; generated history | 4.2.4(c) | lifecycle.test.ts | Pass |
| DOC-REQ-026 Effective date today or later; future activation | 4.2.4(a)(d) | lifecycle.test.ts | Pass |
| DOC-REQ-027 Training gate before effective | 4.2.4(d), 6.2 | lifecycle.test.ts | Pass |
| DOC-REQ-028 One effective revision; previous superseded | 4.2.4(h) | lifecycle.test.ts | Pass |
| DOC-REQ-029 Withdrawal makes effective revision obsolete | 4.2.4(h) | lifecycle.test.ts | Pass |
| DOC-REQ-030 Retraining flag per change type | 6.2 | lifecycle.test.ts | Pass |
| DOC-REQ-040 Revision-due date rule | 4.2.4(b) | lifecycle.test.ts | Pass |
| DOC-REQ-094 DOC events published | PLUGIN_CONTRACT §4 | lifecycle.test.ts | Pass |
| DOC-REQ-090 Master document list (register only; PDF/Excel export not yet) | 4.2.4(c) | master-list.test.ts | Partial: pass |

## AUTH adapter (packages/adapters/auth)

Last run: 2026-11-30, 1 test file, 3 tests passed, coverage 100%.

| Requirement | ISO / source | Test file(s) | Result |
|---|---|---|---|
| AUTH-REQ-001 E-mail/password sign-in, identity in own DB (auth schema) | ADR-0002 | auth.test.ts | Pass |
| AUTH-REQ-002 CredentialVerifier re-checks the password | KER-REQ-140 | auth.test.ts | Pass |
| AUTH-REQ-003 Identity mapped to active tenant user | 5.5.1 | auth.test.ts | Pass |

## Prototype UI (apps/web)

Not under the coverage gate (user decision 2026-11-30). End-to-end smoke test `apps/web/scripts/smoke.ts`: 23 checks after the UI refresh (was 21)
passed on 2026-11-30 (create SOP, refusal while incomplete, sections incl. NA, wrong-password refusal, Prepared, author
cannot check, Checked, Approved for issue -> effective, signatures and generated history shown).
| DOC-REQ-098 My tasks (with segregation of duties) | 5.5.1 | packages/plugins/doc/test/dashboard.test.ts | Pass |
| DOC-REQ-044 Dashboard counts incl. reviews due/overdue | 4.2.4(b) | packages/plugins/doc/test/dashboard.test.ts | Pass |
| AUTH-REQ-004 Sign-up can be closed (closed in the deployed app) | 5.5.1 | packages/adapters/auth/test/auth.test.ts | Pass |
| AUTH-REQ-005 Works behind poolers (search_path on the login role) | ARCHITECTURE §5.1 | packages/adapters/auth/test/auth.test.ts | Pass |
| DOC-REQ-041 Periodic review as a signed step on the effective revision | 4.2.4(b) | packages/plugins/doc/test/periodic-review.test.ts | Pass |
| DOC-REQ-042 "No change" per tenant setting (new revision / renew due date) | 4.2.4(b) | packages/plugins/doc/test/periodic-review.test.ts | Pass |
| DOC-REQ-043 Review reminders/escalation via due items, scheduled on effectivity | 4.2.4(b) | packages/plugins/doc/test/periodic-review.test.ts | Pass |
| DOC-REQ-099 Approval event before effectivity | 6.2, 4.2.4 | packages/plugins/doc/test/lifecycle.test.ts | Pass |
| PEO-REQ-001 Training settings per tenant (no defaults) | 6.2 | packages/plugins/peo/test/setup.test.ts | Pass |
| PEO-REQ-002 Training matrix | 6.2 | packages/plugins/peo/test/setup.test.ts | Pass |
| PEO-REQ-010 Assignment from DOC events, once per person | 6.2 | packages/plugins/peo/test/assign.test.ts | Pass |
| PEO-REQ-011 Reconcile missing assignments | 6.2 | packages/plugins/peo/test/assign.test.ts | Pass |
| PEO-REQ-012 Cancel on superseded/obsolete | 6.2 | packages/plugins/peo/test/assign.test.ts | Pass |
| PEO-REQ-020 Question bank per revision | 6.2 | packages/plugins/peo/test/assessment.test.ts | Pass |
| PEO-REQ-021 Signed, auto-graded, permanent attempts; hidden keys | 6.2 | packages/plugins/peo/test/assessment.test.ts | Pass |
| PEO-REQ-022 Read and understood | 6.2 | packages/plugins/peo/test/assessment.test.ts | Pass |
| PEO-REQ-023 Trainer verification (no self-verification) | 6.2 | packages/plugins/peo/test/assessment.test.ts, gate.test.ts | Pass |
| PEO-REQ-030 Effectivity gate and training status port | 6.2 | packages/plugins/peo/test/gate.test.ts | Pass |
| PEO-REQ-040 Training lists | 6.2 | packages/plugins/peo/test/lists.test.ts | Pass |
| PEO-REQ-050 Permissions, audit, tenant isolation | 6.2 | packages/plugins/peo/test/setup.test.ts, assign.test.ts | Pass |
| KER-REQ-179 Notification read state and unread count | 5.5.3 | packages/kernel/test/notify-read.test.ts | Pass |
| EMAIL-REQ-001 Send through Resend; failures raise | 4.2.5 | packages/adapters/email/test/email.test.ts | Pass |
| EMAIL-REQ-002 Title + absolute in-app link only; escaped | 4.2.5 | packages/adapters/email/test/email.test.ts | Pass |
| EMAIL-REQ-003 Console sender for local development | 4.2.5 | packages/adapters/email/test/email.test.ts | Pass |
| AUTH-REQ-006 Invitations by e-mail with roles | 5.5.1 | packages/adapters/auth/test/users.test.ts | Pass |
| AUTH-REQ-007 Forgotten password reset; 12-character minimum | 5.5.1 | packages/adapters/auth/test/users.test.ts | Pass |
| AUTH-REQ-008 Role changes with reason; no self-lockout | 5.5.1 | packages/adapters/auth/test/users.test.ts | Pass |
| AUTH-REQ-009 Disable / re-enable users | 5.5.1 | packages/adapters/auth/test/users.test.ts | Pass |
| DOC-REQ-100 Approval request / decision notifications | 5.5.3, 4.2.4 | packages/plugins/doc/test/notifications.test.ts | Pass |
| PEO-REQ-041 Training notifications | 6.2, 5.5.3 | packages/plugins/peo/test/notifications.test.ts | Pass |
| KER-REQ-184 Server-generated files, hash-checked reads | 4.2.4, 4.2.5 | packages/kernel/test/files-generated.test.ts | Pass |
| STORAGE-REQ-001 Server-side put/get/head with service key | 4.2.5 | packages/adapters/storage/test/storage.test.ts | Pass |
| STORAGE-REQ-002 Signed downloads ≤ 5 min; browser uploads refused | 4.2.5 | packages/adapters/storage/test/storage.test.ts | Pass |
| STORAGE-REQ-003 Private bucket | 4.2.5 | packages/adapters/storage/test/storage.test.ts | Pass |
| DOC-REQ-054 Uncontrolled-when-printed stamp with time and user | 4.2.4(h) | packages/plugins/doc/test/pdf.test.ts | Pass |
| DOC-REQ-060 PDF in the tenant layout | 4.2.4(e) | packages/plugins/doc/test/pdf.test.ts | Pass |
| DOC-REQ-061 Approved PDF stored once with SHA-256; tamper detected | 4.2.4(e)(g) | packages/plugins/doc/test/pdf.test.ts | Pass |
| DOC-REQ-062 SUPERSEDED / OBSOLETE watermark | 4.2.4(h) | packages/plugins/doc/test/pdf.test.ts | Pass |
| DOC-REQ-050 Only the effective revision is open to all; old revisions need a permission | 4.2.4(d)(h) | packages/plugins/doc/test/access.test.ts | Pass |
| DOC-REQ-092 Permissions per document type and department | 5.5.1, 4.2.4 | packages/plugins/doc/test/access.test.ts | Pass |
| DOC-REQ-095 Reassign document owner; open review follows; signatures untouched | 4.2.4 | packages/plugins/doc/test/access.test.ts | Pass |
| DOC-REQ-051 Distribution list notified on new effective revision | 4.2.4(d) | packages/plugins/doc/test/distribution.test.ts | Pass |
| DOC-REQ-052 Read-and-understood confirmations per tenant setting | 4.2.4(d), 6.2(d) | packages/plugins/doc/test/distribution.test.ts | Pass |
| DOC-REQ-025 Compare two revisions section by section | 4.2.4 | packages/plugins/doc/test/search-compare.test.ts | Pass |
| DOC-REQ-091 Full-text search over effective documents | 4.2.4(d) | packages/plugins/doc/test/search-compare.test.ts | Pass |
| DOC-REQ-013 File-based documents: uploaded PDF with SHA-256, signed, approved copy | 4.2.4(e)(g) | packages/plugins/doc/test/files.test.ts | Pass |
| DOC-REQ-070 External documents register with periodic edition checks | 4.2.4(f) | packages/plugins/doc/test/external.test.ts | Pass |
| DOC-REQ-003 Form numbers from the parent document with system revision suffix | 4.2.4(c) | packages/plugins/doc/test/forms.test.ts | Pass |
| DOC-REQ-080 Signed, versioned retention classes per document type | 4.2.4, 4.2.5 | packages/plugins/doc/test/retention.test.ts | Pass |
| DOC-REQ-081 Keep-until dates; no deletion; signed disposition after the period | 4.2.4, 4.2.5 | packages/plugins/doc/test/retention.test.ts | Pass |
| KER-REQ-162 Start a workflow instance in a declared state for migrated records | 4.2.4 | packages/kernel/test/workflow.test.ts | Pass |
| DOC-REQ-016 Assisted import of a Word SOP into the template sections | 4.2.4 | packages/plugins/doc/test/legacy.test.ts | Pass |
| DOC-REQ-096 Legacy import with migrated history and a signed migration record | 4.2.4, 4.2.5 | packages/plugins/doc/test/legacy.test.ts | Pass |
| DOC-REQ-097 Data quality checks on import, accepted with reasons | 4.2.4 | packages/plugins/doc/test/legacy.test.ts | Pass |
| DOC-REQ-072 QMS scope register, signed and versioned | 4.1.1, 4.2.2(a) | packages/plugins/doc/test/audit-scope.test.ts | Pass |
| DOC-REQ-093 Every DOC change audited; audit view per document | 4.2.4, 4.2.5 | packages/plugins/doc/test/audit-scope.test.ts | Pass |
