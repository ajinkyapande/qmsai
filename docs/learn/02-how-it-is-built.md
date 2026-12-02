# 2. How it is built

## The shape of the system in one picture

```
 Browser  ──►  apps/web (Next.js pages + "server actions")      ← the screens
                  │  calls
                  ▼
        packages/plugins/*  (DOC, PEO, MGT, SUP, QEV, CUS, EQP, VAL, OPS, DDV)   ← the business modules
                  │  use only
                  ▼
        packages/kernel   (identity, tenancy, audit trail, e-signature, workflow,
                           numbering, events, gates, notifications, files, lots)
                  │
                  ▼
        PostgreSQL (one database, one schema, every row has tenant_id, row-level security)
        Object storage (files, PDFs)           Email (Resend)
```

- **apps/web** is the only place that knows about *all* modules. It shows pages, reads forms, and calls module functions.
- **Plugins** are the modules. Each one is a TypeScript package with its own database tables (own schema, e.g. `ops.batch`), its own permissions, and tests.
- **Kernel** is the shared foundation. It has no knowledge of any plugin.
- **Adapters** (`packages/adapters`) connect to the outside world: login (auth), e-mail, file storage.

Stack: TypeScript everywhere, Next.js (App Router) on Vercel, PostgreSQL (Supabase, Mumbai region), pnpm workspaces + Turborepo.

## The rules the code follows (and why)

These are written in `CLAUDE.md` and are enforced by tests. They exist because this is regulated software.

| Rule | What it means | Why |
|---|---|---|
| **Kernel + plugins** | The kernel never imports plugins; plugins never import each other | Modules can be switched on or off per customer, and one module's bug cannot reach another |
| **Plugins talk through events, ports and gates** | A plugin publishes an event ("a revision became effective"); another listens. A *gate* is a named check any plugin can add to a workflow step | Loose coupling |
| **The app composes cross-module logic** | Example: "equipment must be calibrated to record a batch step" lives in `apps/web/lib/step-checks.ts`, which calls EQP and VAL, then hands the answer to OPS | Only the app may know both modules |
| **Every tenant row has `tenant_id`, and the database enforces it** | Row-level security (RLS) makes the database itself refuse cross-company reads | A bug in code cannot leak another customer's data. Tests prove it |
| **All state changes go through audit + e-signature** | Functions such as `appendAuditEvent` and `signRecord` are always called | Every change can be explained |
| **Audit trail is append-only and hash-chained** | Each entry contains a hash of the previous one; the database refuses UPDATE and DELETE | Tampering is detectable |
| **Workflows are data** | A workflow is a stored list of states, transitions, required permission, signature meaning and gates, not `if` statements | Customers can have different flows; it is versioned and auditable |
| **Closed records are immutable** | Database triggers refuse changes to final records | Corrections must be new versions with a reason |
| **Interlocks are hard stops** | A "mandatory" gate cannot be skipped except by a documented, signed QA override | The point of an interlock |
| **100% test coverage + requirement tags** | Every line is covered, and each test is tagged `@req("DOC-REQ-012")` so the traceability matrix (`docs/validation/RTM.md`) is generated | Software used in a QMS must itself be validated |
| **Pinned dependency versions** | Exact versions in `package.json` and a lockfile | Reproducible builds |

## The kernel's building blocks

| Folder in `packages/kernel/src` | What it does | You see it as |
|---|---|---|
| `tenancy` | `withTenant`: starts a database transaction scoped to one company | invisible, always on |
| `identity` | Users, roles, permissions (`hasPermission`) | Users page, who can click which button |
| `audit` | The append-only, hash-chained log | "History" panels |
| `esign` | `signRecord`: re-checks the password and stores a signature with its meaning | "Password — e-signature" fields |
| `workflow` | Versioned state machines (`transition`) with permissions, reasons, gates, signatures | the status of every record |
| `gates` | Registry of named checks | refusals that list reasons |
| `numbering` | Per-company number patterns such as `RGI-LOT-{SEQ}` | automatic numbers |
| `events` | Outbox of events delivered to subscribers | Training assigned after a revision becomes effective |
| `due` | Due items with reminders | tasks and bell notifications |
| `notify` | Notifications and e-mails | the bell, e-mails |
| `files` | Tenant-prefixed storage with short-lived signed links | attachments, PDFs |
| `forms` | Structured form content | SOP layout |
| `lots` | One lot status for the whole system (quarantine, released, rejected) and holds | lot status badges |
| `plugins` | Plugin manifests and per-tenant enable/disable | modules switched on |
| `migrate` | Applies SQL migration files | database upgrades |

## What happens when you click a button (follow one path)

Take "**Release batch**" in Production:

1. The batch page (`apps/web/app/(shell)/production/[batchId]/page.tsx`) shows a form with a password field.
2. Submitting calls a **server action** (`apps/web/app/production-actions.ts`, `batchStepAction`). It runs on the server only.
3. The action opens a database transaction for your company and user (`asUser` → `withTenant`).
4. It calls the OPS plugin: `decideBatch(...)` in `packages/plugins/ops/src/ops.ts`.
5. `decideBatch` asks the **workflow engine** to run the transition "release". The engine checks: do you have permission `ops.release`? Is a signature required? Do the **gates** pass (no open deviation, lot not on hold)?
6. If a gate fails, you get a refusal with reasons. Otherwise `signRecord` verifies your password and stores the signature.
7. The kernel lot status is set to *released* with your signature as evidence. An **audit event** is appended. An **event** is published for other modules.
8. The action redirects back and the page shows "Batch released".

Every module follows this same pattern, which is why reading one module teaches you all of them.

## The database

- Migrations are plain SQL files: `packages/kernel/migrations/0001…0011` for the kernel, and `packages/plugins/<id>/migrations/` per plugin. They are applied in order and never edited afterwards.
- Each plugin owns a schema (`doc`, `peo`, `mgt`, `sup`, `qev`, `cus`, `eqp`, `val`, `ops`, `ddv`).
- Tables that must not change use a trigger that rejects UPDATE/DELETE (`kernel.reject_change()`); records with a final state have a guard trigger.
- The app connects as a role that **cannot bypass RLS**, and sets the tenant for each transaction.

## Where things live (repo map)

```
CLAUDE.md                     rules for AI helpers and for you: read this first
apps/web/app/                 pages (routes) and server actions (*-actions.ts)
apps/web/lib/                 server.ts (wiring), step-checks.ts, review-inputs.ts
apps/web/scripts/             seed, smoke test, live upgrade, user-guide builder
packages/kernel/              shared foundation + migrations
packages/plugins/<id>/        one module: src/, migrations/, test/
packages/adapters/            auth, email, storage
docs/requirements/<ID>.md     what each module must do (requirement IDs)
docs/api/<id>.md              every exported function documented
docs/architecture/            plugin contract, decisions (ADR-xxxx)
docs/validation/RTM.md        generated requirement-to-test matrix
docs/user-guide/              the PDF user guide
docs/learn/                   these notes
docs/source/, docs/analysis/  confidential company material: local only, never pushed
scripts/                      verify, rtm, local-reset, ship-live helpers
.githooks/                    commit rules (message style, no confidential files)
```

## Commands you will actually use

| Command | What it does |
|---|---|
| `pnpm install` | Installs dependencies |
| `pnpm verify` | Typecheck + lint + all tests (100% coverage) + traceability matrix. Prints **VERIFY OK** |
| `pnpm local:reset` | Re-creates the local demo database, starts the app on http://localhost:3000, runs the smoke test |
| `pnpm --filter @qms/web dev` | Starts the app only |
| `pnpm ship:live` | Upgrades the live database, deploys to Vercel and runs a live smoke test |
| `pnpm rtm` | Regenerates the requirement-to-test matrix (never edit it by hand) |

Local demo users and passwords are written to `apps/web/.demo-credentials.local` (git-ignored). Roles: author, checker, approver, reviewer, trainer, controller, admin.

## How a change is made safely

1. **Requirement first.** Edit `docs/requirements/<ID>.md` (a new row with an ID).
2. **Test first.** Write a failing test tagged `@req("<ID>")`.
3. **Implement** in the plugin. Keep it inside that plugin's folder.
4. **Document** the function in `docs/api/<id>.md` (a test fails if you forget).
5. **Screens** go in `apps/web`, and a smoke-test step proves the flow end to end.
6. `pnpm verify` must say **VERIFY OK**. Then commit with a short imperative subject (≤ 50 characters), and open a pull request to `main`.

## Things that surprise newcomers

- **Why so many tiny permission keys?** (`ops.release`, `ddv.approve`…) Roles are just bundles of permissions per company. The code asks only about permissions.
- **Why are there no `UPDATE`s on regulated tables?** Because history must stay. New facts are new rows.
- **Why "server actions" instead of an API?** It keeps secrets and database access on the server and keeps the prototype small.
- **The prototype UI is excluded from the 100% coverage gate** by an explicit decision; the plugins and kernel are not.
- **Vercel is serverless.** No background workers; scheduled work runs through cron calling idempotent routes.
