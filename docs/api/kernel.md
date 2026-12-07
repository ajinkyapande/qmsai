# `@qms/kernel` API reference

The kernel holds everything regulated records need regardless of module (ARCHITECTURE §2.1). Plugins and adapters
import **only** `@qms/kernel` (lint-enforced). Every function below is exported from `packages/kernel/src/index.ts`.

**Conventions**
- *Runs in a tenant transaction* means: call it with the `client` given to you by [`withTenant`](#withtenant). Tenant and
  signed-in user come from that transaction; they are never passed as parameters.
- *Audited* means the call appends to the hash-chained audit trail in the same transaction.
- Requirement IDs refer to [docs/requirements/KERNEL.md](../requirements/KERNEL.md); tests carry `@req("…")` tags.
- A test (`packages/kernel/test/api-docs.test.ts`) fails if an export is missing from this page.

---

## Tenancy and configuration

### `withTenant`
`withTenant<T>(pool, { tenantId, userId? }, fn: (client) => Promise<T>): Promise<T>`

Runs `fn` in one transaction with the tenant (and user) set for that transaction only (`SET LOCAL`). Commits on
success; rolls back and rethrows on error. Rejects ids that are not UUIDs before touching the database. **Every**
tenant-scoped database access goes through it. · KER-REQ-012, 013, 014

```ts
const docs = await withTenant(pool, { tenantId, userId }, (c) => listDocuments(c));
```

### `findTenancyViolations`
`findTenancyViolations(client, schemas: string[]): Promise<{ table, problems[] }[]>`

Lists tables in the given schemas that lack `tenant_id NOT NULL`, enabled + forced RLS, or a policy. An empty array
means compliant. Plugins call it in their tests for their own schema. · KER-REQ-010

### `loadConfig`
`loadConfig(env): { databaseUrl }` — validates `DATABASE_URL` (postgres:// or postgresql://) at start-up; throws a
clear error otherwise. · KER-REQ-032

### `loadMigrationConfig`
`loadMigrationConfig(env): { migrationDatabaseUrl }` — same for `MIGRATION_DATABASE_URL`. · KER-REQ-032

### `runMigrations`
`runMigrations(pool, dir): Promise<string[]>`

Applies `*.sql` files of `dir` in name order, each in its own transaction, recording a SHA-256 checksum; returns the
names applied now. Refuses to continue if an applied file changed. Use an **admin** connection. · KER-REQ-030, 031

### `KERNEL_MIGRATIONS_DIR`
Absolute path of the kernel's migration folder; plugins and apps apply it before their own folders.

---

## Audit trail

### `appendAuditEvent`
`appendAuditEvent(client, { action, recordType, recordId, recordVersion?, before?, after?, reason? }): Promise<{ seq, hash }>`

Appends one event for the current tenant through the database function `kernel.audit_append`. Actor and time come
from the transaction (database clock). Events form a gap-free SHA-256 chain per tenant and can never be changed or
deleted. Runs in a tenant transaction. · KER-REQ-020…025

### `verifyAuditChain`
`verifyAuditChain(client): Promise<{ ok: true, headSeq, headHash } | { ok: false, brokenAtSeq }>`

Recomputes the current tenant's chain; detects changed content, broken links, gaps and removed tail events.
· KER-REQ-024

### `GENESIS_HASH`
32 zero bytes: the `prev_hash` of every tenant's first audit event.

---

## Users, roles, permissions

### `createUser`
`createUser(client, { email, displayName }): Promise<userId>` — creates an active user in the current tenant; e-mail
unique per tenant ignoring case. Audited (`kernel.user.created`). · KER-REQ-100

### `setDisplayName`
`setDisplayName(client, { userId, displayName }): Promise<void>` — the signed-in user for themselves, or a holder of
`kernel.user.admin` for anyone. Trimmed, not empty. Audited with before / after (`kernel.user.renamed`). · KER-REQ-103

### `setUserStatus`
`setUserStatus(client, { userId, status: "active" | "disabled", reason }): Promise<void>` — reason required; disabled
users hold no permissions. Audited. Throws `unknown user`. · KER-REQ-100, 101

### `deleteUnusedUser`
`deleteUnusedUser(client, { userId, reason }): Promise<{ email, displayName }>` — the caller needs `kernel.user.admin` and cannot
be the user; reason required. Deletes a user who never did anything: no audit event, signature, record or task in any module
(any column named `*_user_id` or `*_by` in a tenant table) names them. Otherwise throws "this user has history in the system and
cannot be deleted; disable the user instead". Role links and notifications are removed with the user; audited as
`kernel.user.deleted` with the e-mail, name and roles. · KER-REQ-104

### `defineRole`
`defineRole(client, { key, name, permissions[] }): Promise<void>` — creates or replaces a role and its permission
list. Audited (`kernel.role.defined`). · KER-REQ-101

### `assignRole`
`assignRole(client, { userId, roleKey, reason }): Promise<void>` — reason required; throws `unknown role`. Audited and
publishes `kernel.user.role_changed`. · KER-REQ-102

### `removeRole`
`removeRole(client, { userId, roleKey, reason }): Promise<void>` — throws if the role is not assigned. Audited and
publishes `kernel.user.role_changed`. · KER-REQ-102

### `hasPermission`
`hasPermission(client, userId, permission): Promise<boolean>` — true only through a role of an **active** user.
· KER-REQ-101

---

## Numbering

### `defineNumberingScheme`
`defineNumberingScheme(client, { key, pattern, padding }): Promise<void>` — pattern with exactly one `{SEQ}` and other
`{UPPER_CASE}` tokens, padding 1–10. Example: `RGI-SOP-{DEPT}-{SEQ}`, padding 3. · KER-REQ-110

### `nextNumber`
`nextNumber(client, schemeKey, tokens = {}): Promise<string>`

Gap-free per tenant, scheme and token values; safe under concurrency; a rolled-back transaction releases the
number. Fails for unknown schemes and missing/unknown/malformed tokens. · KER-REQ-111…113

```ts
await nextNumber(c, "sop", { DEPT: "SCM" }); // "RGI-SOP-SCM-001"
```

---

## Domain events

### `publishEvent`
`publishEvent(client, { type, version, payload, correlationId?, causationId? }): Promise<eventId>` — writes to the
outbox in the caller's transaction. `type` = `<plugin>.<entity>.<verb>`, `version` ≥ 1. · KER-REQ-120, 121

### `dispatchEvents`
`dispatchEvents(pool, tenantId, subscribers[], { maxAttempts = 5 }?): Promise<{ delivered, failed, dead }>`

Delivers one tenant's pending events. Each subscriber `{ name, types[], handle(client, event) }` runs in its own
transaction together with its delivery record: at most one successful delivery per event and subscriber, even with
overlapping runs. Failures are retried on later runs, then marked dead. · KER-REQ-122…124

---

## Gates (interlocks)

### `GateRegistry`
`new GateRegistry()` · `register(gate, { id, plugin, mandatory?, check(client, context) })` ·
`evaluate(client, gate, context): Promise<{ gate, outcome, checks[], evaluationId }>`

A gate passes only if every evaluated check passes. When a check's plugin is not enabled, the tenant's setting decides
(`enforce` fail, `record_only` not evaluated (default), `off` skipped). Mandatory and kernel checks always run; a check
that throws counts as failed. Every evaluation is stored. · KER-REQ-130…134

### `setGateAbsentMode`
`setGateAbsentMode(client, { gate, provider, mode }): Promise<void>` — per-tenant setting for a missing provider.
· KER-REQ-131

### `setPluginEnabled`
`setPluginEnabled(client, { plugin, enabled }): Promise<void>` — enables/disables a plugin for the current tenant;
records are never deleted. Audited. · KER-REQ-131

---

## Electronic signatures

### `signRecord`
`signRecord(client, verifier, { credentials, meaning, reason?, recordType, recordId, recordVersion, content }): Promise<SignResult>`

Signs a record version for the transaction's signed-in, **active** user after re-checking credentials through the
`CredentialVerifier` port. Stores meaning, reason, record reference, content hash and method; permanent. Returns
`{ ok: false, reason: "no_user" | "user_inactive" | "invalid_credentials" }` on refusal (audited, no signature).
Throws if `meaning` is blank. · KER-REQ-140…143

### `verifySignatureBinding`
`verifySignatureBinding(client, signatureId, content): Promise<boolean>` — true if `content` still has the signed
hash; throws `unknown signature`. · KER-REQ-144

### `canonicalJson`
`canonicalJson(value): string` — JSON with object keys sorted at every level. · KER-REQ-145

### `contentHash`
`contentHash(value): string` — SHA-256 hex of `canonicalJson(value)`. · KER-REQ-145

---

## Workflow engine

### `parseWorkflowDefinition`
`parseWorkflowDefinition(input): WorkflowDefinition` — validates a definition (states, initial, finals, transitions,
segregation-of-duties references, signature meanings, events, state due dates); throws naming the first problem.
· KER-REQ-150, 178

### `publishWorkflowDefinition`
`publishWorkflowDefinition(client, input): Promise<version>` — validates and publishes the next immutable version.
Audited. · KER-REQ-150

### `startWorkflow`
`startWorkflow(client, { workflowKey, recordType, recordId }): Promise<WorkflowInstance>` — one instance per record,
pinned to the latest version; schedules a due item if the initial state has one. Audited, publishes
`kernel.workflow.started`. · KER-REQ-151, 178
Optional `startAt: { state, reason }` starts a migrated record (e.g. a legacy approved document) in a declared
state instead of the initial one; the reason is required and audited (`startedAt`, `reason`). · KER-REQ-162

### `transition`
`transition(client, { gates, verifier }, { instanceId, action, reason?, expectedVersion?, signature?, content?, recordVersion?, gateContext? }): Promise<TransitionResult>`

Checks in order: stale version, closed record, action allowed from the state, signed-in user, permission, segregation
of duties, reason, signature present, gates, signature valid. On success it changes state, appends a permanent
history step, audits and publishes `kernel.workflow.transitioned` (+ the transition's event) in one transaction.
Refusals return `{ ok: false, code, message }`, change nothing and are audited. · KER-REQ-152…161

### `getWorkflowInstance`
`getWorkflowInstance(client, instanceId): Promise<WorkflowInstance>` — throws `unknown workflow instance`.

---

## Due dates and notifications

### `scheduleDueItem`
`scheduleDueItem(client, { kind, recordType, recordId, title, link, dueAt, reminderDays?, assigneeUserId? | assigneePermission?, escalateAt?, escalateToPermission? }): Promise<id>`
— one open item per kind + record; scheduling again replaces the dates. · KER-REQ-170

### `completeDueItem`
`completeDueItem(client, { kind, recordType, recordId, status? = "done" }): Promise<boolean>` — closes the open item;
false if none was open. · KER-REQ-171

### `runDueScan`
`runDueScan(pool, tenantId, { now? }): Promise<{ reminders, overdue, escalations }>` — creates reminder (latest
offset passed), overdue and escalation notifications, each once; repeatable. · KER-REQ-172…177

### `createNotifications`
`createNotifications(client, { userIds[], kind, title, link, dedupeKey }): Promise<created>` — in-app inbox entries, at
most once per user and dedupe key. · KER-REQ-176

### `listInbox`
`listInbox(client, userId): Promise<InboxItem[]>` — newest first. · KER-REQ-176

### `countUnread`
`countUnread(client, userId): Promise<number>` — unread notifications of the signed-in user (bell badge). Throws for
anyone else's id. · KER-REQ-179

### `markNotificationsRead`
`markNotificationsRead(client, userId, ids?): Promise<changed>` — marks the signed-in user's notifications read (the
given ids, or all). Read ones stay in the inbox; other users' ids are ignored. · KER-REQ-179

### `deliverNotifications`
`deliverNotifications(pool, tenantId, notifier, { maxAttempts = 3 }?): Promise<{ sent, failed }>` — sends undelivered
notifications through the `Notifier` port with **title and link only**; records results and retries. · KER-REQ-176

---

## Files

`FileStore` port: `signedUploadUrl`, `signedDownloadUrl`, `head`, and for server-side files `put(path, bytes, contentType)`
and `get(path)`.

### `requestUpload`
`requestUpload(client, store, { maxBytes, allowedContentTypes }, { plugin, recordType, recordId, fileName, contentType, size }): Promise<{ fileId, path, uploadUrl, expiresInSeconds }>`
— checks type/size and path parts, creates a pending record under `t/<tenant>/…`, returns a signed URL valid ≤ 5 min.
· KER-REQ-180

### `confirmUpload`
`confirmUpload(client, store, { fileId, sha256 }): Promise<void>` — requires the stored object with the declared size;
records the SHA-256. Audited. · KER-REQ-181

### `requestDownload`
`requestDownload(client, store, fileId): Promise<{ url, expiresInSeconds, fileName }>` — stored files of the current
tenant only; audited. · KER-REQ-182

### `storeGeneratedFile`
`storeGeneratedFile(client, store, { plugin, recordType, recordId, fileName, contentType }, bytes): Promise<{ fileId, sha256 }>`
— a file the system produced (e.g. an approved PDF): written through `store.put`, hashed (SHA-256), recorded as
stored under `t/<tenant>/…`, audited `kernel.file.generated`. Refuses empty files. · KER-REQ-184

### `readStoredFile`
`readStoredFile(client, store, fileId): Promise<Uint8Array>` — reads a stored file of the current tenant through
`store.get` and **throws if its SHA-256 no longer matches** (never serves a changed file silently). Audited
`kernel.file.read`. · KER-REQ-184

### `SIGNED_URL_SECONDS`
`300`: the maximum lifetime of signed URLs.

---

## Forms

### `parseFormSchema`
`parseFormSchema(input): FormSchema` — fields of type text, textarea, number, date, boolean, select; optional `health`
classification. Rejects duplicate keys, choices without options, min > max. · KER-REQ-190

### `validateFormData`
`validateFormData(schema, data): { ok: true, data } | { ok: false, errors[] }` — all problems at once. · KER-REQ-191

### `createFormRecord`
`createFormRecord(client, templates, { formNumber, recordType, recordId, data }): Promise<FormRecordResult>` — uses the
effective template from the `ControlledTemplateProvider` port; stores form number, template version and the
controlled flag. Audited. · KER-REQ-192

### `correctFormRecord`
`correctFormRecord(client, { formRecordId, data, reason }): Promise<FormRecordResult>` — adds a new version with a
reason, validated against the original template version. · KER-REQ-193

### `readFormRecord`
`readFormRecord(client, formRecordId, { version? }): Promise<FormRecordView>` — masks `health` fields unless the reader
holds `kernel.health_data.view`. · KER-REQ-194

### `HEALTH_DATA_PERMISSION`
`"kernel.health_data.view"`.

---

## Plugins

### `definePluginManifest`
`definePluginManifest(input): PluginManifest` — validates a plugin manifest and its namespace rules. · KER-REQ-200, 201

### `checkInstalledPlugins`
`checkInstalledPlugins(manifests[]): void` — unique ids, hard dependencies installed, migration files prefixed with
the plugin id. · KER-REQ-202

## Lot status (KER-REQ-210…213)

The kernel keeps lot state, holds and history; modules decide (and check their own permissions and signatures).

### `registerLot`
`registerLot(client, { lotNumber, item, kind: "material" | "product", quantity?, unit?, origin }): Promise<string>` —
starts in quarantine; lot number unique per tenant. Audited. · KER-REQ-210

### `getLot`
`getLot(client, { lotId? | lotNumber? }): Promise<LotView | null>` — with holds and status history.

### `listLots`
`listLots(client, { status? }): Promise<LotListItem[]>` — newest first, with the number of active holds.

### `placeLotHold`
`placeLotHold(client, { lotId, source, reference, reason }): Promise<string>` — audited; publishes
`kernel.lot.hold_placed`. · KER-REQ-211

### `liftLotHold`
`liftLotHold(client, { holdId, reason })` — once; audited.

### `setLotStatus`
`setLotStatus(client, { lotId, status: "quarantine" | "released" | "rejected", reason, signatureId? })` — release
refused while a hold is active; append-only history with the acting user and signature id; publishes
`kernel.lot.status_changed`. · KER-REQ-212

### `lotUsable`
`lotUsable(client, { lotId? | lotNumber? }): Promise<boolean>` — released and no active hold. · KER-REQ-213

### Lot types
`LotListItem`, `LotStatus`, `LotView` — see the source.
