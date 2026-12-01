# QMS Platform — Reach Global India Pvt. Ltd. (ISO 13485:2016 / EU MDR 2017/745)

## What this is
Paperless QMS. Modular "kernel + plugins" architecture. Source of truth for
requirements: @docs/source/ (ISO 13485:2016, Mind Map brief QMS-DEV-BRIEF-2026-01,
Quality Manual RGI-QM-001 Rev 03). Never invent regulatory requirements; if unsure, ask.

## Company facts that shape the design
- Scope: design, manufacture, sale of sterilization packaging (reels, pouches, wraps),
  sterilization process indicators, PPE (gowns/coveralls), dental consumables.
- Sterilization (EtO), micro testing, stability studies, pest control are OUTSOURCED
  -> need supplier + quality-agreement control (ISO 13485 4.1.5, 7.4), not in-house sterilization modules.
- Installation and servicing are NOT applicable (justified in Quality Manual).
- Cleanroom ISO 7 for reel/pouch making. SAP is used by the company (vendor-validated).
- Document numbering style: RGI-SOP-<DEPT>-NNN (e.g. SCM, QA), forms RGI-SOP-SCM-007-F01-00
  (F = form no., last two digits = form revision), manual RGI-QM-001 Rev NN. Make patterns per-tenant config.

## Facts learned from Reach Global's real SOPs (see Appendix D for problems found)
- SOP layout (template RGI-SOP-QA-001-F01-00): header (SOP no., revision, effective date, revision-due date,
  copy no.), then Purpose, Scope, Definition, Health & Safety, Responsibility/Accountability, Material,
  Procedure, Calibrations, Process map, Reference, Cross reference, Annexures, Abbreviations, Revision history,
  and a Prepared By / Checked By / Approved By signature block. Model SOPs as STRUCTURED data and
  render this layout to PDF. Approval = 3-step workflow (author -> checker -> approver).
- Periodic review every 2 years (e.g. effective 02/01/2026, due 01/01/2028) is routine. Revision history
  entries like "No change, periodic revision" must be a first-class workflow, not a new document.
- Training: one Training Assessment Record per SOP per trainee (form RGI-SOP-QA-002-F03-00): 10 questions x 2 marks
  = 20 (true/false + fill-in-the-blank), trainer and trainee signatures. Pass mark not stated in source - ASK.
- The SAP in use looks like SAP Business One (screens: Business Partner Master Data, Item Master Data,
  Purchase Order, Goods Receipt PO, Landed Cost) accessed through Remote Desktop. CONFIRM with Quality/IT.
  SAP stays system of record for vendor master, item master, PO, GRN, landed cost and inventory.
  The QMS owns the QUALITY view only (vendor qualification status, quality agreements, evaluations,
  incoming-inspection results, supplier CAPA). Do NOT rebuild SAP functions. Build a read-only SAP adapter
  port first. Connectivity from Vercel to an RDP-hosted SAP is an open architecture question.
- Landed cost (SOP SCM-008) and SAP data-entry work instructions (SCM-004/005) are finance/ERP procedures:
  keep them as controlled documents, do not build modules for them.

## Product model
Multi-tenant SaaS sold to many medical-device companies (~100 users in total initially).
Reach Global India is tenant #1 / design partner, NOT a special case: nothing company-specific
may be hard-coded. Company specifics (SOP numbering, departments, workflows, retention periods,
enabled plugins) are per-tenant configuration.

## Multi-tenancy rules (non-negotiable)
- Shared database, shared schema. EVERY tenant-owned table has tenant_id (NOT NULL).
- PostgreSQL Row-Level Security on every tenant-owned table. The app sets the tenant per
  transaction (SET LOCAL app.tenant_id) and connects with a role that cannot bypass RLS.
- Automated tests must prove tenant A can never read/write tenant B data (API, jobs, files, search, exports).
- Object-storage paths are prefixed by tenant; access only via short-lived signed URLs.
- Audit trail and hash chain are per tenant. Numbering sequences are per tenant.
- Plugin enablement, workflows, retention rules and settings are per tenant.
- Vendor/super-admin access to tenant data is separate, minimal, time-boxed and audit-logged.
- Tenant data export (full, open format) and offboarding must be designed in from the start;
  records must remain retrievable for the retention period.
- Design so a large tenant can later be moved to a dedicated database without code changes.

## MVP scope (first release)
Kernel (auth, tenancy, RBAC, e-signature, audit trail, workflow engine, notifications, numbering,
file store) + DOC (document & records control) + PEO (training, auto-assigned from DOC revisions).
Everything else is later. SAP integration is later (design the port only).

## Architecture rules (non-negotiable)
1. Kernel never imports from plugins. Plugins never import from other plugins.
2. Plugins talk only through: (a) domain events on the event bus, (b) kernel "ports"
   (interfaces), (c) the Gate registry for interlocks. See docs/architecture/PLUGIN_CONTRACT.md.
3. Every plugin ships a typed manifest (plugin.manifest.ts, validated with a schema): id, version, depends_on, permissions,
   workflows, events published/subscribed, gates provided/consumed, ISO clauses covered.
4. Every state change on a regulated record goes through the kernel audit trail +
   e-signature service. No direct DB writes that bypass it.
5. Workflows are DATA (versioned state-machine definitions), not hard-coded if/else.
6. Closed records are immutable. Corrections = new version + reason-for-change.
7. Interlocks (hard stops) are non-bypassable except documented QA override
   with e-signature + reason code, itself audit-logged.

## Stack (decided)
TypeScript end to end. Next.js (App Router) + React, deployed on Vercel. PostgreSQL (managed,
external, Mumbai-region where possible) with a typed ORM + SQL migrations. Object storage for
files (Vercel Blob or S3). pnpm + Turborepo monorepo: packages/kernel, packages/plugins/*.

## Platform constraints (Vercel = serverless)
- No long-running processes, no local disk persistence, no Celery/Redis-style workers.
- Scheduled work -> Vercel Cron hitting idempotent route handlers.
- Long or retryable work -> durable queue/workflow (e.g. Vercel Workflow, Inngest or QStash).
  Every job must be idempotent and resumable.
- Plugins are compiled into the build and toggled by DB config (enable/disable).
  "Install" = a deployment, not a runtime download.
- All state lives in Postgres / object storage. Audit trail is append-only at DB level
  (no UPDATE/DELETE grants, hash-chained rows).
- Deploys: protected main branch, immutable deployments, lockfile committed, pinned versions.

## Commands
Prereqs: Node 24 (`/opt/homebrew/opt/node@24/bin` on PATH), pnpm via corepack, PostgreSQL 16 on port 5433
(`brew services start postgresql@16`). Tests recreate the `qms_test` database (TEST_ADMIN_URL, see .env.example).
- `pnpm install` · `pnpm typecheck` · `pnpm lint` · `pnpm test` (100% coverage gate) · `pnpm check` (all three)
- Compact helpers (prefer these; small output): `pnpm verify` (check + RTM, prints VERIFY OK) ·
  `pnpm uncovered <package dir>` (uncovered file:line) · `pnpm rtm` (regenerates docs/validation/RTM.md from @req tags;
  never edit it by hand) · `pnpm local:reset` (reseed, restart dev, smoke) · `pnpm ship:live` (live DB upgrade, deploy,
  live smoke). Batch checklist: skill `qms-batch` (.claude/skills). Git hooks (core.hooksPath .githooks) refuse
  confidential files and enforce cbea.ms commit subjects; `QMS_SKIP_GUIDE=1` skips the user-guide rebuild.
- `MIGRATION_DATABASE_URL=… pnpm migrate` applies SQL migrations (packages/kernel/migrations)
- Local demo app (apps/web, PROTOTYPE UI excluded from the coverage gate by user decision 2026-11-30):
  `pnpm --filter @qms/web seed` (recreates DB qms_local + demo users, writes apps/web/.env.local),
  `pnpm --filter @qms/web dev` (http://localhost:3000, bound to 127.0.0.1), `pnpm --filter @qms/web smoke` (end-to-end check).
  Restart `dev` after every `seed` (the seed creates a new tenant id). Without RESEND_API_KEY, mails are printed and
  appended to apps/web/.mail-outbox.local (git-ignored); the smoke test follows invitation links from there.
- PDF user guide: `docs/user-guide/QMS-User-Guide.md` -> `.pdf`. `pnpm --filter @qms/web guide:screens` (fresh seed + dev
  running; headless Chrome) refreshes screenshots; `guide:pdf` rebuilds the PDF. The pre-commit hook rebuilds the PDF
  for every commit touching the app, packages or guide (enable per clone: `git config core.hooksPath .githooks`).

## Workflow rules
- Plan first (Plan Mode) for anything touching more than one file or any workflow.
- Test first: write failing tests, then implement. Tag each test with requirement IDs:
  `@req("DOC-REQ-012")`. The RTM is generated from these tags.
- Coverage: 100% line, branch, function and statement coverage, enforced in CI for every package
  (kernel, plugins, adapters, app). Any excluded line needs an inline ignore comment with a written reason;
  exclusions are listed in the release's validation report. Coverage never replaces requirement-tagged tests.
- API docs: every exported function/constant is documented in docs/api/<package>.md (tests enforce it, KER-REQ-004).
- One plugin per branch/session. Small commits. Never refactor kernel inside a plugin branch.
- Pin every dependency version (software validation needs reproducible builds).
- After finishing: update docs/requirements/<plugin>.md, docs/validation/RTM, CHANGELOG.
- Requirements change: update the requirement file FIRST, then plan, then code.

## Working principles (adapted from the public "Karpathy-inspired" CLAUDE.md guidelines)
1. Think before coding. State assumptions. If something is ambiguous, present the options and ask;
   do not pick silently. If confused, stop and say what is unclear. Push back if a simpler way exists.
2. Simplicity first. Write the minimum code that meets the requirement; no speculative features,
   no abstraction for single-use code. EXCEPTION: the architecture, multi-tenancy, audit-trail and
   plugin rules in this file are requirements, not speculation. Follow them even when a shortcut is shorter.
3. Surgical changes. Touch only what the task needs. Match existing style. Do not refactor or delete
   unrelated code; mention it instead. Remove only the orphans your own change created.
   Every changed line must trace to a requirement ID or task.
4. Goal-driven execution. Turn each task into verifiable success criteria (tests first), state a short
   plan with a check per step, and loop until the checks pass. Never mark done without running them.
