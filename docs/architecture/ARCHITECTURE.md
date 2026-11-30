# ARCHITECTURE — Paperless QMS (multi-tenant SaaS)

**Deliverable 3, part 1 of 2.** Companion: [PLUGIN_CONTRACT.md](PLUGIN_CONTRACT.md). Decisions: [decisions/](decisions/).
**Status:** Draft for review, 2026-11-30. Not approved.
**Builds on:** [D1 gap analysis](../analysis/01-gap-analysis.md), [D1B SOP analysis](../analysis/01B-sop-analysis.md), [D2 module consolidation](02-module-consolidation.md), CLAUDE.md (stack, multi-tenancy and architecture rules: these are requirements and are not re-decided here).

---

## 1. Context and constraints

| Constraint | Consequence |
|---|---|
| Multi-tenant SaaS for medical-device companies; Reach Global India (RGI) is tenant #1, never a special case | Everything company-specific is tenant configuration: numbering, departments, workflows, retention, forms, enabled plugins |
| ~100 users in total at first; small team and budget | Boring, proven tech; one Postgres; no microservices; no self-run infrastructure |
| Vercel serverless | No long-running processes, no local disk, no in-memory state between requests. Schedules = Cron; long/retryable work = durable workflow; all state in Postgres / object storage |
| Regulated records (ISO 13485 4.2.4, 4.2.5; brief cross-cutting rules) | Every state change goes through kernel audit + e-signature; closed records immutable; append-only hash-chained audit |
| Software must be validated by each customer (4.1.6) | Reproducible builds (pinned versions, lockfile), traceability (RTM), change notifications, a validation package from us (§13) |

## 2. Technology choices

The stack itself (TypeScript, Next.js App Router on Vercel, managed PostgreSQL, object storage, pnpm + Turborepo) is fixed. These are the choices left open by CLAUDE.md:

| Concern | Choice | Status | Why (short) | ADR |
|---|---|---|---|---|
| ORM + migrations | **Drizzle ORM** + plain SQL migration files | Accepted | Thin layer over SQL; RLS policies, grants and triggers live in reviewed SQL migrations; explicit transactions make `SET LOCAL app.tenant_id` reliable; no query engine binary on serverless | [0001](decisions/ADR-0001-orm-drizzle.md) |
| Authentication | **Better Auth** (self-hosted library, data in our Postgres) | Accepted | No third-party identity store; sessions, MFA (TOTP), organisations; SSO plugins later. **E-signature is a separate kernel service**, not delegated to the auth library | [0002](decisions/ADR-0002-auth-better-auth.md) |
| Event bus | **Transactional outbox in Postgres** + dispatcher | Accepted | Event written in the same transaction as the state change, so no lost or phantom events; no extra vendor | [0003](decisions/ADR-0003-event-bus-outbox.md) |
| Durable jobs / workflows | **Vercel Workflow** (run state pinned to the deployment's region) for multi-step jobs; **Vercel Cron** for schedules | Accepted, re-check maturity before first use | Native to Vercel, retries/steps/durable sleep; payloads carry IDs only | [0004](decisions/ADR-0004-jobs-vercel-workflow.md) |
| PDF generation | **@react-pdf/renderer** for documents/records; **pdf-lib** to merge and stamp | Accepted | Pure JavaScript, no headless browser on serverless; deterministic layout for the SOP template | [0005](decisions/ADR-0005-pdf.md) |
| File store | **Vercel Blob, private store**, behind a `FileStore` port; S3 as drop-in alternative | Accepted | Private stores + short-lived signed URLs are GA (June 2026); store region selectable (bom1 available) | [0006](decisions/ADR-0006-file-store.md) |
| Database host | Postgres 16+ with RLS, PITR, pooler; **vendor open** | **Open** (user: decide later) | Neon has no Mumbai region; Supabase and AWS RDS/Aurora both offer ap-south-1 | [0007](decisions/ADR-0007-database-host.md) |
| Tenancy model | Shared DB, shared schema, RLS | Accepted (confirmed) | §5 | [0008](decisions/ADR-0008-multitenancy-rls.md) |
| SAP connectivity | Read-only adapter ports; transport **open** | **Open** | SAP B1 reached via Remote Desktop today (Q-002) | [0009](decisions/ADR-0009-sap-connectivity.md) |
| Region / residency | Prefer Mumbai for all stateful services; configurable per deployment | **Open** (user: not a requirement yet) | Q-054 | [0010](decisions/ADR-0010-region-residency.md) |
| Validation of inputs, manifests, settings | **Zod** schemas | Accepted | One schema language for manifests, settings, form schemas, event payloads |
| E-mail | Transactional e-mail provider behind a `Notifier` port | Accepted (vendor at build time) | Messages carry no record content, only "you have a task" + link |
| Search | Postgres full-text search (`tsvector`) under RLS | Accepted | No external index, so isolation stays enforced by the database |

**Versions:** every dependency is pinned to an exact version in the first build session, and the versions are recorded in the ADR and in the release's software bill of materials. No version is fixed in this document.

## 3. Requirements that are hard on serverless, with solutions

| Requirement (source) | Why it is hard | Solution |
|---|---|---|
| Compile a DHF / DHR / device-file binder as one PDF (brief M-13, M-15; 4.2.3) | Hundreds of pages; exceeds request time and memory | Workflow job: one step per section renders a PDF part to the file store; the final step merges with pdf-lib, stamps page numbers and a manifest page with file hashes; the user gets a notification + signed link. Steps are idempotent (keyed by binder id + part id) |
| Scheduled reminders and escalations (brief §5: 30/15/0 days, overdue escalation) | No timers in memory | Vercel Cron calls `/api/cron/due-scan` (e.g. hourly). For each tenant, select items whose `next_action_at <= now()`, enqueue notification/escalation jobs with an idempotency key `(item, rule, due_at)`. Missed runs are harmless: the next scan catches up |
| Periodic review due, revalidation due, evaluation due (DOC, VAL, SUP) | Same | Same due-scan; due dates are stored columns computed from tenant rules (e.g. "effective + 2 y − 1 d", D1B Q-052) |
| Cleanroom sensor feeds (brief M-10, optional per D1 §4) | No long-lived connections or polling loops | Optional: a signed HTTPS ingestion endpoint (per-tenant API key) that a site data logger pushes to in batches, or CSV import. Manual rounds are the default |
| Long reports / exports (tenant export, trend reports) | Time limits | Async workflow → file in store → notification + signed link. Never built inside a request |
| Advisory notice / recall "capable of being put into effect at any time" (8.3.3, D1 §3.7) | Must not depend on optional plugins or batch jobs | CUS recall workflow needs only kernel + CUS; distribution list from OPS traceability when enabled, else manual/CSV list; e-mail sends are workflow steps with retries and a per-recipient delivery log |
| ERP data (SAP) | SAP is behind Remote Desktop, not reachable from Vercel (Q-002) | Adapter pattern with push or pull transport (ADR-0009). The QMS never calls SAP inside a user request |
| Large uploads (scanned legacy SOPs, certificates) | Request body limits | Client uploads directly to the file store with a short-lived signed PUT URL; the server then records metadata + hash |

## 4. Runtime view

```mermaid
sequenceDiagram
  participant U as User (browser)
  participant N as Next.js route / server action
  participant A as Auth (Better Auth)
  participant T as Tenant context
  participant P as Plugin service (e.g. DOC)
  participant K as Kernel services
  participant DB as Postgres (RLS)
  U->>N: request (session cookie)
  N->>A: validate session, MFA state
  A-->>N: user, tenant membership, roles
  N->>T: begin transaction; SET LOCAL app.tenant_id, app.user_id
  T->>P: call use-case (e.g. approve revision)
  P->>K: workflow.transition(record, "approve", signature)
  K->>K: check role + SoD + gates; verify e-signature re-auth
  K->>DB: update record state
  K->>DB: append audit event (hash-chained)
  K->>DB: insert outbox event
  T->>DB: COMMIT (all or nothing)
  N-->>U: response
  Note over DB: dispatcher later reads outbox → subscribers (idempotent)
```

Rule: a plugin **never** writes a regulated record's state directly. It calls `kernel.workflow.transition(...)` or `kernel.records.createVersion(...)`, which do the audit, signature and outbox writes in the same transaction. A DB trigger on regulated tables rejects updates that do not carry the current transaction's audit marker (defence in depth, §7).

## 5. Multi-tenancy

### 5.1 Model (confirmed)

Shared database, shared schema, `tenant_id uuid NOT NULL` on every tenant-owned table, PostgreSQL Row-Level Security on every one of them. This is the CLAUDE.md rule. It is confirmed because at ~100 users a database per tenant would multiply migration, backup and validation effort, while RLS gives a database-enforced boundary.

| Element | Design |
|---|---|
| DB roles | `qms_owner` (owns tables; used only by migrations), `qms_app` (runtime; `NOBYPASSRLS`, not owner, no DDL, **no UPDATE/DELETE on audit tables**), `qms_platform` (reads platform tables only: tenants, routing, entitlements), `qms_readonly_support` (see §8.3) |
| Policies | `ALTER TABLE … ENABLE ROW LEVEL SECURITY; ALTER TABLE … FORCE ROW LEVEL SECURITY;` and a policy `USING (tenant_id = current_setting('app.tenant_id')::uuid) WITH CHECK (same)` on every tenant table. `current_setting` without the `missing_ok` flag errors if unset, so a forgotten tenant context fails closed |
| Setting the tenant | Only inside a transaction: `SET LOCAL app.tenant_id = …` (kernel `withTenant(tenantId, fn)` helper). Works with a transaction-mode connection pooler (PgBouncer / Supavisor / RDS Proxy) because `SET LOCAL` lives only for the transaction |
| Cross-tenant jobs | Cron/workflows first read the tenant list through `qms_platform`, then run one transaction per tenant with `withTenant`. No job runs with a "superuser" connection |
| Platform tables (no tenant_id) | `tenant`, `tenant_routing`, `plugin_entitlement`, `platform_admin`, `support_access_grant`, `release`. Kept minimal; contain no regulated data |
| Object storage | Path prefix `t/<tenant_id>/<plugin>/<record_type>/<record_id>/<file_uuid>`; files are private; access only by signed URLs valid ≤ 5 minutes (configurable), issued after an RLS-checked lookup of the file record |
| Search | `tsvector` columns in tenant tables, so search inherits RLS |
| Numbering | Per-tenant sequences in a `number_sequence(tenant_id, scheme, scope, next_value)` table, incremented with `SELECT … FOR UPDATE` in the record's transaction (gap-free per scheme, e.g. `RGI-SOP-SCM-NNN`) |
| Audit | Per-tenant hash chain (§7) |

### 5.2 Tenant lifecycle

| Stage | What happens |
|---|---|
| Provision | Platform admin creates the tenant → seed default roles, workflows, numbering schemes, retention classes, form templates from a **tenant template** (a versioned config bundle); RGI's bundle is one such template (D1B §6). Entitlements set which plugins may be enabled |
| Configure | Tenant admins edit settings validated by each plugin's settings schema; every config change is audit-logged and versioned (config is part of the validated state, deliverable 5) |
| Operate | Usage limits per tenant (noisy neighbour): API rate limit per tenant and per user, max concurrent workflow runs per tenant, max upload size and storage quota, report jobs queued per tenant. Statement timeout on `qms_app` (e.g. 15 s) |
| Export | On demand or at offboarding: a workflow writes a ZIP with JSON + CSV per table (open schema documented), all rendered PDFs, all files with SHA-256 manifest, the audit chain with a verification script. Export itself is audit-logged |
| Offboard | Access disabled; data kept read-only for the agreed retention period (retention classes, D1 §3.9) or handed over and then destroyed by a signed disposition record. Destruction never happens implicitly |
| Move to dedicated DB | `tenant_routing(tenant_id, db_ref)` decides the connection pool used by `withTenant`. Migration = export/import of that tenant's rows into a new database with the same schema + audit-chain verification, then switch the routing row. No code change; the same RLS policies still apply there |

### 5.3 Isolation tests (required by CLAUDE.md)

A shared test suite runs in CI against a real Postgres with **two tenants seeded with identical-looking data** (RGI fixture and synthetic "Tenant B"):

| Surface | Test |
|---|---|
| Every tenant table | Generated test: as tenant A, `SELECT`/`UPDATE`/`DELETE` rows of tenant B returns 0 rows / is rejected; an `INSERT` with tenant B's id fails the `WITH CHECK` |
| Schema guard | Test fails if any table in the tenant schema lacks `tenant_id`, RLS enabled + forced, and a policy (catches new tables) |
| API | Every route called with tenant A's session and tenant B's record ids returns 404 |
| Jobs | Due-scan and event subscribers run for A never touch B (assert via audit rows) |
| Files | Signed-URL issuance for B's file from A's session is refused; path prefix asserted |
| Search & exports | A's search and export contain no B identifiers |
| Missing context | A query without `SET LOCAL` raises an error (fail closed) |

## 6. Workflow engine (workflows are data)

Definitions are versioned JSON (validated by a Zod schema), stored per tenant, seeded from plugin defaults, editable only through a controlled change (they are part of validated configuration).

```mermaid
classDiagram
  class WorkflowDefinition {
    key "doc.revision"
    version 3
    states[]
    transitions[]
    status Draft|Active|Retired
  }
  class Transition {
    from, to, action
    requiredRoles[]
    sod[] (e.g. notSameUserAs: preparedBy)
    signature: meaning, reasonRequired
    gates[] (e.g. doc.revision.make_effective)
    sla: dueIn, escalateTo, escalateAfter
    effects[] (events to emit)
  }
  WorkflowDefinition "1" --> "*" Transition
```

| Rule | Detail |
|---|---|
| Pinning | A record stores `workflow_key` + `workflow_version` at creation and keeps them until closed. A new definition version applies to new records only (or to open records through an explicit, audited migration) |
| Guards | A transition succeeds only if: the user holds a required role in the tenant (and department scope where defined); every SoD rule passes; every gate passes (or is overridden per PLUGIN_CONTRACT §6); the e-signature is valid if one is required |
| Example (RGI SOP approval, D1B / CLAUDE.md) | `Draft → In review (Checked By) → Approved (Approved By) → Effective`; meanings "Prepared", "Checked / reviewed for adequacy", "Approved for issue"; SoD: three different users |
| Example (periodic review) | `Effective → Under periodic review → (no change) Effective` with a review record, or `→ Revision started`; whether no-change bumps the revision is tenant config (Q-036) |
| SLA | Due date per state; overdue → notification to assignee, then escalation to the configured role after N days (the brief's numbers are defaults, all configurable) |

## 7. Audit trail and e-signature

### 7.1 Audit trail

| Property | Design |
|---|---|
| Content | `audit_event(tenant_id, seq, occurred_at, actor_user_id, actor_on_behalf_of, action, record_type, record_id, record_version, before jsonb, after jsonb, reason, signature_id, request_id, prev_hash, hash)` |
| Append-only | Only an `audit.append(...)` function (SECURITY DEFINER, owned by a role that has INSERT only) writes it; `qms_app` has EXECUTE on the function and SELECT on the table, **no INSERT/UPDATE/DELETE**; a trigger also rejects UPDATE/DELETE for every role |
| Hash chain | Per tenant: `seq` is gap-free (per-tenant counter row locked in the transaction); `hash = SHA-256(prev_hash ‖ canonical_json(event without hash))`. Writes are serialised per tenant, which is acceptable at this scale |
| Verification | Daily workflow recomputes each tenant's chain and records a "chain verified up to seq N, head hash H" event; any break raises a platform incident and a tenant notification. Head hashes are also written daily to the file store as a tamper-evidence anchor |
| Time | `occurred_at = now()` from the database (single clock, UTC); displayed in the tenant's time zone (RGI: IST) |
| Readability | Every record has an audit view and a PDF/CSV audit export (brief §5) |

### 7.2 E-signature

| Property | Design |
|---|---|
| Record | `signature(tenant_id, id, user_id, signed_at, meaning, reason, record_type, record_id, record_version, record_content_hash, auth_method)`; written in the same transaction as the transition and referenced from the audit event |
| Re-authentication | At signing, the user re-enters their password (and an MFA code if MFA is on), checked by the kernel against Better Auth's credential store. Policy options (each signature vs. within N minutes) are tenant config: **Q-056** |
| Meaning | Defined per transition in the workflow definition, shown to the signer, printed on the PDF ("Approved for issue — A. Name — 2026-…") |
| Binding | `record_content_hash` = hash of the record version being signed; a later change creates a new version and invalidates nothing silently |
| Who | Only named users; no shared accounts; a signature cannot be delegated (on-behalf-of is recorded for data entry only, never for signing) |

### 7.3 Closed-record immutability

Records carry `status` and `version`. When a record reaches a closed state (as defined in its workflow), a trigger blocks UPDATE of that row. A correction = `kernel.records.createVersion(record, changes, reason)` → new row version, link to the previous one, audit event, and re-approval if the workflow requires it.

## 8. RBAC, segregation of duties, privileged access

### 8.1 RBAC

Roles are per tenant (seeded from the tenant template: e.g. RGI Exec SCM, Sr Exec SCM, Quality Manager, QC Officer…). Permissions are declared by plugins in their manifests (`doc.revision.approve`, `sup.lot.release`…). Assignment can be scoped by department or site. Role changes are audit-logged and emit `kernel.user.role_changed` (consumed by PEO for training needs).

### 8.2 SoD rule types (from D1 §3.11)

| Rule | Example | Where declared |
|---|---|---|
| `notSameUserAs(field)` | Approver ≠ preparer; checker ≠ preparer | Workflow transition |
| `notInScopeOf(field)` | Auditor ≠ member of audited department (8.2.4) | Workflow transition (QEV) |
| `notPerformerOf(step)` | Releaser ≠ person who did the inspection/IPQC (8.2.6, Q-030) | Workflow transition (SUP/OPS) |
| `notSubjectOf` | Trainer ≠ trainee | PEO assessment workflow |

Rules are data; tenants may tighten but not remove rules marked `mandatory` by the plugin (e.g. auditor independence, which ISO requires).

### 8.3 Vendor / super-admin access

No standing access to tenant data. A **support access grant** (`support_access_grant`) is requested by a vendor engineer, approved by a tenant admin (or by the vendor's own two-person rule in an emergency, with notice to the tenant), limited in time (default 4 h) and scope (read-only by default). While active, the app may set `app.tenant_id` for that engineer; every action is written to **the tenant's** audit trail with the grant id. Grants expire automatically.

## 9. Data model

### 9.1 Kernel master data

```mermaid
erDiagram
  TENANT ||--o{ DEPARTMENT : has
  TENANT ||--o{ APP_USER : "members"
  APP_USER }o--o{ ROLE : "role assignment (scoped)"
  DEPARTMENT ||--o{ ROLE : "scope"
  TENANT ||--o{ SITE : has
  SITE ||--o{ AREA : "rooms / cleanroom"
  TENANT ||--o{ PRODUCT_FAMILY : has
  PRODUCT_FAMILY ||--o{ PRODUCT : contains
  TENANT ||--o{ PARTY : "customers / suppliers / service providers"
  TENANT ||--o{ ITEM : "materials & products (ERP code)"
  ITEM ||--o{ LOT : "lots / batches"
  LOT ||--o{ LOT_STATUS_CHANGE : "quality status history"
  PARTY ||--o{ EXTERNAL_REF : "ERP codes (SAP BP)"
  ITEM ||--o{ EXTERNAL_REF : "ERP codes (SAP item)"
  TENANT ||--o{ FILE_OBJECT : stores
  TENANT ||--o{ FORM_RECORD : "form engine instances"
```

| Entity | Notes |
|---|---|
| PARTY | Identity only (name, type, address, external refs). Supplier *quality* attributes live in SUP; customer *quality* data in CUS |
| ITEM / LOT | Lot `quality_status` ∈ {quarantine, released, released_under_concession, rejected, on_hold, returned}; changed only via `kernel.lots.changeStatus(lot, to, reason, signature)` called by plugin workflows (D2 change #4) |
| FORM_RECORD | Instance of a DOC-controlled form template version (schema id + version), owned by a plugin record (D2 change #5) |
| FILE_OBJECT | Path, size, SHA-256, content type, uploaded_by, linked record; never deleted except through a retention disposition |
| RETENTION | `retention_class(tenant_id, key, anchor, period)` + each record's computed `retain_until` (D1 §3.9, values per Q-008/Q-028) |

### 9.2 Plugin entities (summary; full models in deliverable 4)

```mermaid
erDiagram
  DOCUMENT ||--|{ DOCUMENT_REVISION : DOC
  DOCUMENT_REVISION ||--o{ TRAINING_ASSIGNMENT : "PEO (by event)"
  TRAINING_ASSIGNMENT ||--o{ ASSESSMENT_ATTEMPT : PEO
  SUPPLIER_QUALITY ||--o{ SUPPLIER_APPROVAL : "SUP (per scope)"
  SUPPLIER_QUALITY ||--o{ QUALITY_AGREEMENT : SUP
  RECEIPT_INSPECTION }o--|| LOT : "SUP → kernel lot"
  NONCONFORMANCE }o--o| LOT : QEV
  NONCONFORMANCE ||--o{ CAPA : QEV
  COMPLAINT }o--o| LOT : CUS
  ADVISORY_NOTICE ||--o{ NOTICE_RECIPIENT : CUS
  EQUIPMENT ||--o{ CALIBRATION : EQP
  VALIDATED_PROCESS ||--o{ VALIDATION_STUDY : VAL
  BATCH_RECORD }o--|| LOT : OPS
  RISK_FILE ||--o{ HAZARD : DDV
```

Cross-plugin links (e.g. a training assignment pointing at a document revision) are stored as **typed references** (`ref_type`, `ref_id`) without foreign keys across plugin schemas, so a plugin can be disabled without breaking the other's tables. Each plugin has its own Postgres schema (`doc`, `peo`, `sup`…); the kernel has `kernel` and `platform`.

## 10. Integration

### 10.1 SAP (ERP) adapter

| Port (kernel) | Data (read-only first) | Used by |
|---|---|---|
| `ErpPartnerSource` | Business Partner code, name, group, status | SUP (link supplier ↔ BP) |
| `ErpItemSource` | Item code, name, group, batch-managed flag, UOM | SUP, OPS |
| `ErpPurchaseSource` | PO number, date, BP, lines, due dates | SUP (approved-vendor monitor, on-time metric) |
| `ErpReceiptSource` | GRPO number, PO ref, BP, item, qty, batch, date | SUP (creates receipt inspection) |

- The adapter normalises data into an `erp_inbox` table (per tenant, RLS). Plugins consume `kernel.erp.receipt_received` etc. events, never SAP itself.
- Idempotent on the SAP document number + line.
- **Write-back** (BP inactive, quarantine warehouse transfer) is a separate, optional port, `ErpQualityWriteback`. It stays disabled until Q-046 is answered.

**Transport options** (ADR-0009, open):
- **(a) Push relay:** a small agent on the SAP server/network reads the SAP B1 Service Layer or DI API and pushes signed batches to `/api/ingest/erp`. No inbound firewall opening. Recommended if IT agrees.
- **(b) Pull:** the Service Layer is exposed to the internet through a secure tunnel/VPN with IP allow-listing.
- **(c) File drop:** a scheduled export of CSV files to the file store.

All three implement the same ports. Until one is chosen, MVP/Phase 2 can enter ERP codes manually.

### 10.2 Other integrations

| Integration | Design |
|---|---|
| E-mail / SMS | `Notifier` port; provider at build time; templates per tenant; content = task title + link only (no record content), so no regulated data in third-party mail logs |
| Barcode / DataMatrix | Only if UDI is required (Q-019): generate GS1 DataMatrix images server-side for labels; scanning = browser camera or USB scanner input. OPS, Phase 3 |
| Cleanroom sensors | Optional ingestion endpoint (§3) |
| Identity (SSO) | Later: SAML/OIDC per tenant through Better Auth plugins |

## 11. Security

| Area | Design |
|---|---|
| Authentication | E-mail + password (strong policy, breached-password check), TOTP MFA (mandatory for admin and signer roles by default; tenant may require for all, Q-056), session idle timeout (default 30 min) and absolute timeout (12 h), lockout after repeated failures, all events audit-logged |
| Authorisation | Server-side checks only (route handlers / server actions); RLS as the second line |
| Encryption | TLS everywhere; encryption at rest by DB and store providers; application-level encryption (envelope, per-tenant key) for fields classified as health information (Q-015) |
| Secrets | Vercel environment variables (per environment); no secrets in the repo; rotation documented |
| Files | Private store, tenant-prefixed paths, signed URLs ≤ 5 min, content-type and size checks, SHA-256 stored and verified on download for regulated records |
| Health information (4.2.5) | Data classification on form fields (`classification: health`), masked in lists/exports unless the user has the permission, encrypted at application level, access logged |
| Dependencies | Pinned versions, lockfile, automated vulnerability scan; upgrades go through change control (§14) |
| Backups | §12 |

## 12. Deployment and operations

| Topic | Design |
|---|---|
| Environments | `dev` (per-branch previews with seeded fake data only, never tenant data), `validation` (customer-facing pre-release for their validation), `production` |
| Release | Protected `main`; PR review + CI (type-check, lint, unit, workflow, permission, isolation, contract tests; **100% line/branch/function/statement coverage gate**, exclusions only with a written inline reason listed in the validation report); release = tagged, immutable Vercel deployment; promotion `validation → production` after release sign-off; instant rollback to the previous deployment (DB migrations are expand/contract so rollback stays safe) |
| Region | Prefer Mumbai (Vercel `bom1`, DB ap-south-1, Blob store `bom1`, workflow state pinned to the function region). Configurable per deployment (ADR-0010) |
| Backups | Provider PITR (target ≥ 7 days) + daily logical dump to a separate storage account/region retained per contract; file store versioned/backed up. **Quarterly restore test** into an isolated environment, with audit-chain verification and a signed restore report (evidence for customers) |
| DR targets | Proposed RPO ≤ 15 min (PITR), RTO ≤ 8 h; to be confirmed (**Q-055**) |
| Time sync | Database `now()` is the only clock for regulated timestamps; servers are managed and NTP-synced by the providers |
| Monitoring | Error tracking, uptime checks, audit-chain verification alerts, due-scan heartbeat alert (cron missed) |
| On-prem | Not offered initially. The design (Postgres + S3-compatible store + workflow port) keeps it possible, but it would be a separate deployment target and validation effort |

## 13. Supplier control and software-validation evidence (4.1.5, 4.1.6)

### 13.1 What we (the vendor) need from our suppliers

| Supplier | Evidence to obtain and keep current |
|---|---|
| Vercel | SOC 2 Type II / ISO 27001 reports, DPA, subprocessor list, region and data-handling documentation (Blob, Workflow, Functions), uptime SLA, incident and change notices |
| DB host (ADR-0007) | SOC 2 / ISO 27001, DPA, backup/PITR and restore terms, region guarantees, maintenance/upgrade notices |
| E-mail provider | DPA, subprocessors, data retention of message logs |
| Others (error tracking, etc.) | DPA; configured to send no record content |

These are tracked in our own supplier register: we are a supplier to our customers, and our providers are suppliers to us.

### 13.2 What we supply to customers (each tenant validates its use, 4.1.6)

| Item | Content |
|---|---|
| Validation package per release | Intended use, risk assessment of functions, requirements (per plugin), RTM (ISO clause → requirement → test → result, generated from test tags), executed test evidence from CI, known issues, release notes |
| Configuration baseline | Export of the tenant's validated configuration (workflows, forms, retention, settings) with version and hash, so customers validate *their* configuration |
| Change notification | Advance notice of releases with impact classification (no impact / config impact / functional change), and a validation environment to test before promotion |
| Supplier audit support | Questionnaire answers, remote audit access to the SDLC evidence, security policies, quality agreement template between us and customers |

Full approach: deliverable 5.

## 14. Extensibility and change

| Change type | Where it lives | Control |
|---|---|---|
| Tenant settings, numbering, retention periods, roles, notification timings | Tenant configuration (DB), validated by plugin settings schemas | Tenant-level change record + audit; included in the configuration baseline |
| Workflow definitions, form templates | Tenant configuration, versioned | Controlled change (DOC for forms); new version applies to new records |
| Feature flags (per plugin feature, per tenant) | Entitlement + settings | Audit-logged |
| Code (new requirement, bug fix) | Repository | Requirement file first → plan → failing tests tagged with requirement IDs → code → RTM regenerated → release notes → validation package |

**Compatibility rules:**
- Plugins, event schemas and ports each follow semantic versioning (PLUGIN_CONTRACT §7).
- DB migrations use expand/contract.
- No breaking change to an event or port without a new major version and a deprecation window of at least one release.
- Records created under an old workflow version stay on it.

## 15. Open items

| Item | Status | Linked questions |
|---|---|---|
| ADR-0007 DB host | Open: choose before first build session using the ADR's criteria | — |
| ADR-0009 SAP transport | Open | Q-002, Q-046, Q-048 |
| ADR-0010 Region / residency | Open | Q-054 |
| E-signature policy (re-auth frequency, MFA) | Configurable; default proposed | Q-056 |
| Interlock override policy | Mechanism designed; use subject to policy | Q-057 |
| RPO / RTO | Proposed | Q-055 |
| Health-data classification | Mechanism designed | Q-015 |
