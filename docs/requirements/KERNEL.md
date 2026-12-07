# KERNEL — Requirements (foundation slice)

**Status:** Draft, 2026-11-30. KER-REQ-001…032: **implemented, all tests passing** (see docs/validation/RTM.md). Covers only the first build slice: tooling, tenancy/RLS, audit trail and migrations. The full kernel requirements (auth, e-signature, workflow engine, numbering, files, forms, notifications, events, gates) come next and get IDs from KER-REQ-100 onward.
**Sources:** CLAUDE.md (multi-tenancy, architecture and platform rules), [ARCHITECTURE.md](../architecture/ARCHITECTURE.md) §5, §7, §12, [ADR-0001](../architecture/decisions/ADR-0001-orm-drizzle.md), [ADR-0008](../architecture/decisions/ADR-0008-multitenancy-rls.md).
Tests reference these IDs as `@req("KER-REQ-NNN")`. Priority for the whole slice: MVP.

## 1. Build and quality gates

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-001 | The repository is a pnpm + Turborepo monorepo with `packages/kernel` and `packages/plugins/*`. Every dependency is pinned to an exact version, and the lockfile is committed | 4.1.6; CLAUDE.md (reproducible builds) |
| KER-REQ-002 | CI fails unless line, branch, function and statement coverage are each 100% for every package. Exclusions need an inline reason | CLAUDE.md (coverage rule) |
| KER-REQ-003 | A lint rule fails the build when the kernel imports from a plugin, or a plugin imports from another plugin | CLAUDE.md architecture rule 1 |
| KER-REQ-004 | Every exported function and constant of every package is documented in `docs/api/<package>.md`; a test in each package fails when an export is undocumented | User request 2026-11-30; 4.1.6 (validation evidence) |

## 2. Tenancy and Row-Level Security

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-010 | Every tenant-owned table has `tenant_id uuid NOT NULL`, Row-Level Security enabled **and forced**, and a tenant-isolation policy. An automated schema guard fails if any table in a tenant schema breaks this rule | 4.2.5 (security, integrity); CLAUDE.md |
| KER-REQ-011 | The runtime database role cannot bypass RLS, does not own the tables, and has no DDL rights | CLAUDE.md |
| KER-REQ-012 | The tenant is set only per transaction (`SET LOCAL` semantics) by the kernel `withTenant` helper. The helper rejects ids that are not UUIDs, commits on success and rolls back on error | CLAUDE.md |
| KER-REQ-013 | Queries on tenant tables without a tenant context fail. They never return rows of every tenant | CLAUDE.md (fail closed) |
| KER-REQ-014 | Inside tenant A's context, tenant B's rows cannot be read, inserted, updated or deleted | CLAUDE.md (isolation tests) |

## 3. Audit trail

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-020 | Audit events are appended only through the kernel append function. The runtime role has no INSERT, UPDATE or DELETE rights on the audit table | 4.2.4, 4.2.5; CLAUDE.md (append-only, no UPDATE/DELETE grants) |
| KER-REQ-021 | UPDATE, DELETE and TRUNCATE on the audit table are rejected for every role, including the table owner | 4.2.5 (changes to records remain identifiable) |
| KER-REQ-022 | Each tenant's audit events form a gap-free sequence (1, 2, 3…) that stays gap-free under concurrent appends | 4.2.5; ARCHITECTURE §7.1 |
| KER-REQ-023 | Each event stores `hash = SHA-256(prev_hash ‖ canonical event text)`; the first event of a tenant chains from 32 zero bytes | CLAUDE.md (hash-chained rows) |
| KER-REQ-024 | A verification function recomputes a tenant's chain and reports the first broken sequence number, or OK with the head sequence and hash | ARCHITECTURE §7.1 |
| KER-REQ-025 | An audit event records who (actor), what (action, record type, id, version), when (database clock, UTC), before/after values and reason | 4.2.5; brief §5 |

## 4. Configuration and migrations

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-030 | Database migrations are plain SQL files applied in name order, each in its own transaction, and recorded with a SHA-256 checksum. Re-running applies nothing new | ADR-0001; 4.1.6 (controlled change) |
| KER-REQ-031 | The runner refuses to continue if an already applied migration file has changed (checksum mismatch) | 4.1.6 |
| KER-REQ-032 | Runtime configuration (database URL) is validated at start-up; an invalid configuration stops the app with a clear error | *(engineering)* |

---

# Slice 2 — identity, numbering, events, gates, e-signature

**Status:** Draft, 2026-11-30. KER-REQ-100…145: **implemented, all tests passing** (docs/validation/RTM.md). The workflow engine (slice 3) uses all of these.

## 5. Users, roles and permissions

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-100 | Each tenant has its own users. An e-mail address is unique within a tenant, ignoring case. A user is `active` or `disabled` | 5.5.1; ARCHITECTURE §8.1 |
| KER-REQ-101 | Roles and their permissions are defined per tenant. A user has a permission only through an assigned role, and only while the user is active | 5.5.1 |
| KER-REQ-102 | Assigning or removing a role needs a reason, is written to the audit trail, and publishes `kernel.user.role_changed` | 5.5.1, 4.2.5; PLUGIN_CONTRACT §4 |
| KER-REQ-103 | A user can change their own display name; an administrator (`kernel.user.admin`) can change anyone's. The name cannot be empty; the change is written to the audit trail with before and after, and earlier signatures keep the user id they were made with | 5.5.1, 4.2.5; user request 2026-12-01 | M |
| KER-REQ-104 | An administrator (`kernel.user.admin`) can delete a user who never did anything: no audit event, signature, record or task in any module names them. Anyone with history is refused and should be disabled instead, so history stays attributable. The user cannot delete themselves, a reason is required, role links and notifications go with the user, and the deletion is audited with who they were | 5.5.1; 4.2.5 |

## 6. Numbering

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-110 | A numbering scheme is defined per tenant as a pattern with exactly one `{SEQ}` token, other `{TOKEN}` placeholders and a padding of 1–10 digits (e.g. `RGI-SOP-{DEPT}-{SEQ}`, padding 3) | 4.2.4(e); CLAUDE.md (patterns per tenant) |
| KER-REQ-111 | Numbers are gap-free per tenant, scheme and token values (e.g. one counter per department), including under concurrent requests. A rolled-back transaction does not use up a number | 4.2.4(e); DOC-REQ-002 |
| KER-REQ-112 | Numbers are rendered with zero padding (`RGI-SOP-SCM-007`); values larger than the padding keep all digits | 4.2.4(e) |
| KER-REQ-113 | Requesting a number with a missing, unknown or malformed token value, or an unknown scheme, fails with a clear error | 4.2.4(e) |

## 7. Domain events (transactional outbox)

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-120 | Events are stored in the outbox in the same transaction as the state change; a rolled-back transaction leaves no event | ADR-0003 |
| KER-REQ-121 | Each event has a type `<plugin>.<entity>.<verb>`, a version ≥ 1, a JSON payload, the actor from the transaction context, a correlation id and an optional causation id | PLUGIN_CONTRACT §4 |
| KER-REQ-122 | The dispatcher delivers each event to each subscriber of its type at most once successfully: the subscriber's work and the delivery record commit together, and re-running the dispatcher delivers nothing again | PLUGIN_CONTRACT §4 (idempotency) |
| KER-REQ-123 | A failing subscriber is retried on later runs; after a configurable number of attempts the delivery is marked dead and is no longer retried. The last error is kept | PLUGIN_CONTRACT §4 (dead-letter) |
| KER-REQ-124 | Dispatch runs per tenant: one tenant's run never delivers another tenant's events | CLAUDE.md (jobs isolation) |

## 8. Gate registry (interlocks)

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-130 | A gate passes only if every evaluated check passes. A gate with no checks passes. Each check reports pass/fail with a reason | CLAUDE.md rule 7; PLUGIN_CONTRACT §6 |
| KER-REQ-131 | When the plugin providing a check is not enabled for the tenant, the tenant's setting for that check decides: `enforce` (fail: cannot verify), `record_only` (not evaluated, gate not failed; the default) or `off` (skipped) | PLUGIN_CONTRACT §6 |
| KER-REQ-132 | Checks marked mandatory, and kernel checks, are always evaluated | PLUGIN_CONTRACT §6 |
| KER-REQ-133 | A check that throws an error counts as failed (fail closed), with the error message as the reason | CLAUDE.md rule 7 |
| KER-REQ-134 | Every gate evaluation is stored with gate name, context, outcome, per-check results, actor and time | CLAUDE.md rule 7 (audit-logged) |

## 9. Electronic signatures

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-140 | A signature is created only for the signed-in user (the transaction's user), only if that user is active and their credentials are re-verified at the moment of signing, through a `CredentialVerifier` port | 4.2.4, 4.2.5; ARCHITECTURE §7.2 |
| KER-REQ-141 | A signature stores signer, database time, meaning (required), optional reason, record type/id/version, the SHA-256 hash of the signed content and the authentication method | ARCHITECTURE §7.2 |
| KER-REQ-142 | A rejected signature attempt (wrong credentials, other user, inactive user) creates no signature but is written to the audit trail | 4.2.5; ARCHITECTURE §11 |
| KER-REQ-143 | Signatures cannot be changed or deleted by any role | 4.2.5 |
| KER-REQ-144 | A signature can be checked against the record's current content: it still matches only if the content hash is unchanged | ARCHITECTURE §7.2 (binding) |
| KER-REQ-145 | The content hash uses a canonical JSON form (sorted keys), so the same content always gives the same hash | ARCHITECTURE §7.2 |

---

# Slice 3 — workflow engine

**Status:** Draft, 2026-11-30. KER-REQ-150…161: **implemented, all tests passing** (docs/validation/RTM.md). Due dates, reminders and escalation (SLA) need the scheduler and come in a later slice.
Sources: CLAUDE.md architecture rules 4–7, ARCHITECTURE §6, §7.3, §8.2; DOC plan §4.

## 10. Workflow definitions and instances

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-150 | A workflow is defined as data (states, initial state, final states, transitions). A definition is validated before it is published, and an invalid one is rejected with the reason. Each publish creates the next version number; published versions are never changed. Publishing is audited | CLAUDE.md rule 5; 4.1.6 |
| KER-REQ-151 | A workflow instance is started for one record (one instance per record type + id) in the definition's initial state, and stays on the definition version it started with, even after newer versions are published | ARCHITECTURE §6 (pinning) |
| KER-REQ-152 | An action is allowed only from the states its transition lists. A record in a final state is closed: no further action is allowed | CLAUDE.md rule 6; 4.2.5 |
| KER-REQ-153 | Only a signed-in, active user holding the transition's permission may perform it | 5.5.1 |
| KER-REQ-154 | Segregation of duties: a transition can forbid the user who performed named earlier actions on the same instance (e.g. approver ≠ preparer ≠ checker) | 5.5.1, 4.2.4(a); D1 §3.11 |
| KER-REQ-155 | A transition can require a reason | 4.2.4, 4.2.5 |
| KER-REQ-156 | A transition can name gates. All are evaluated; any failure blocks the transition; the evaluation is stored and linked to the step | CLAUDE.md rule 7 |
| KER-REQ-157 | A transition can require an e-signature with the meaning fixed by the definition. The signature is bound to the content being signed; a rejected signature blocks the transition | 4.2.4(a); ARCHITECTURE §7.2 |
| KER-REQ-158 | A successful transition changes the state, appends a step to the instance history (action, states, user, signature, gate evaluation, reason, time), writes the audit trail and publishes `kernel.workflow.transitioned` (plus the transition's own event, if defined), all in one transaction | CLAUDE.md rule 4 |
| KER-REQ-159 | Concurrent changes are safe: transitions on one instance are serialised, and a caller can pass the instance version it saw; a stale version is refused | DOC-REQ-014 (concurrent edits) |
| KER-REQ-160 | A refused attempt (not allowed, closed, no user, permission, segregation of duties, missing reason, gate failure, signature missing or rejected, stale version) changes nothing, returns the reason code, and is written to the audit trail | 4.2.5; ARCHITECTURE §11 |
| KER-REQ-161 | Instance history steps cannot be changed or deleted by any role | 4.2.5 |
| KER-REQ-162 | A workflow instance for a migrated record can start in a declared state (e.g. "approved" for a legacy document) instead of the initial state; this needs a reason and is audited; the definition governs every later transition | 4.2.4, 4.2.5 (migration) |

---

# Slice 4 — due dates and notifications, file store, form engine

**Status:** Draft, 2026-11-30. KER-REQ-170…194: **implemented, all tests passing** (docs/validation/RTM.md).
Sources: brief §5 (notifications, escalation), ARCHITECTURE §3 (due-scan), §5.1 (object storage), §9.1, §11 (files, health data); ADR-0006; D2 change #5 (form engine); DOC-REQ-043, 071.

## 11. Due dates, reminders, escalation, notifications

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-170 | A due item ties a due date to a record (kind + record type + id). There is at most one open due item per kind and record; scheduling again replaces the dates | brief §5 |
| KER-REQ-171 | Completing or cancelling a due item stops all its reminders and escalations | brief §5 |
| KER-REQ-172 | Reminders are sent at configured offsets before the due date (e.g. 30/15/0 days), each one only once | brief M-01; DOC-REQ-043 |
| KER-REQ-173 | Once the due date has passed, an overdue notice is sent once | brief §5 |
| KER-REQ-174 | If an escalation date is set and passed, the item is escalated once to the users holding the escalation permission | brief §5 (auto-escalation) |
| KER-REQ-175 | Recipients are the assigned user, or else every active user holding the assigned permission | 5.5.1 |
| KER-REQ-176 | Each notification is stored in the user's in-app inbox and sent through a `Notifier` port with only a title and a link (no record content). The delivery result is recorded; one failed delivery does not stop the others | ARCHITECTURE §10.2, §11 |
| KER-REQ-177 | The due scan runs per tenant, can run any number of times without duplicating notifications, and catches up after missed runs | ARCHITECTURE §3 |
| KER-REQ-178 | A workflow state can define a due period, assigned permission and escalation. Entering the state schedules a due item for the instance; leaving it completes the item | ARCHITECTURE §6 (SLA) |
| KER-REQ-179 | Users see how many of their notifications are unread and mark their own notifications read (one or all); read notifications stay in the inbox; nobody can read or mark another user's notifications | 5.5.3 (internal communication) |

## 12. File store

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-180 | Uploads are requested first: content type and size are checked against allowed limits; a pending file record is created under the path `t/<tenant>/<plugin>/<record type>/<record id>/<file id>`; a signed upload URL valid for at most 5 minutes is returned through the `FileStore` port | CLAUDE.md (tenant prefix, signed URLs); ADR-0006 |
| KER-REQ-181 | An upload is confirmed only if the stored object exists with the declared size. The SHA-256 is recorded and the confirmation is audited | 4.2.4(g), 4.2.5 (integrity) |
| KER-REQ-182 | A download URL (valid at most 5 minutes) is issued only for a stored file of the current tenant. Each download is audited | CLAUDE.md; DOC-REQ-093 |
| KER-REQ-183 | File records cannot be deleted by the application; files are only removed through a later retention disposition | 4.2.4(g), 4.2.5 |
| KER-REQ-184 | Files the system generates itself (e.g. approved PDFs) are written by the server, hashed (SHA-256), recorded under the tenant path and audited; reading one back checks the hash and refuses a changed file instead of serving it | 4.2.4(e)(g), 4.2.5 |

## 13. Form engine

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-190 | A form schema lists fields (key, label, type text / long text / number / date / yes-no / choice, required, limits, options, classification). Invalid schemas are rejected (duplicate keys, choices without options, bad limits) | D2 change #5; DOC-REQ-071 |
| KER-REQ-191 | Submitted data is validated against the schema: required fields, types, limits, allowed options; unknown fields are rejected. All errors are reported together | 4.2.5 (records legible, complete) |
| KER-REQ-192 | A form record stores the form number and template version supplied by the `ControlledTemplateProvider` port, and whether the template was controlled; creation is audited | 4.2.4, 4.2.5; PLUGIN_CONTRACT §5 |
| KER-REQ-193 | Form records are never changed. A correction creates a new version with a reason; earlier versions remain readable | CLAUDE.md rule 6; 4.2.5 (changes identifiable) |
| KER-REQ-194 | Fields classified as health information are masked when read by a user without the permission to view health data | 4.2.5 (confidential health information); Q-015 |

---

# Slice 5 — plugin manifests

**Status:** Draft, 2026-11-30. KER-REQ-200…202: **implemented, all tests passing**. Source: PLUGIN_CONTRACT §2, CLAUDE.md architecture rule 3.

| ID | Requirement | ISO / source |
|---|---|---|
| KER-REQ-200 | Every plugin declares a manifest that is validated: id (short lower-case), semantic version, kernel API range, dependencies, ISO clauses, permissions, record types, workflows, events published/subscribed, gates provided/consumed, migrations folder | CLAUDE.md rule 3 |
| KER-REQ-201 | A plugin may only declare permissions, record types, workflows and published events in its own namespace (`<id>.…`) | PLUGIN_CONTRACT §1, §4 |
| KER-REQ-202 | The set of installed plugins is checked as a whole: plugin ids are unique, every hard dependency is present, and every migration file of a plugin starts with the plugin id (so migration names never collide) | PLUGIN_CONTRACT §3 |

## 15. Lot status (KER-REQ-210…213)

**Status:** Draft, 2026-12-01. Source: D2 change 4 (lot / product quality status lives in kernel master data, changed
only through a kernel status service; plugins own the decisions), D1 §3.6 and rows 7.5.8, 8.2.6 (one status model as
the basis for release and dispatch interlocks; identity of the releaser recorded). Callers (plugins) check permissions
and signatures; the kernel keeps the state, the holds and the history.

| ID | Requirement | Source |
|---|---|---|
| KER-REQ-210 | A lot (material or product) is registered with a lot number unique per tenant, item, optional quantity and unit, and the module that created it; it starts in quarantine | D2 change 4; 7.5.8 |
| KER-REQ-211 | Any module can place a hold on a lot with its source, reference and reason, and lift it with a reason; holds are kept with who placed and lifted them | D2 change 4; D1 §3.6 |
| KER-REQ-212 | A lot's status changes to released or rejected (or back to quarantine) only with a reason and the acting user; release is refused while a hold is active; every change is kept in an append-only history and the audit trail, with the signature id when the caller signed | 7.5.8, 8.2.6; D1 8.2.6 |
| KER-REQ-213 | `lotUsable` answers whether a lot is released and has no active hold, for release, issue and dispatch interlocks | D2 change 4 |
