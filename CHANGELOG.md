# Changelog

## Unreleased

### Added
- Monorepo scaffold: pnpm workspaces + Turborepo, TypeScript 6.0 (strict), Vitest with a 100% coverage gate,
  ESLint with import-boundary enforcement (kernel ↛ plugins, plugin ↛ plugin), all versions pinned.
- Kernel foundation (KER-REQ-001…032): migration runner with checksums; DB roles; tenant registry;
  `withTenant` (transaction-scoped tenant context); forced Row-Level Security helper and schema guard;
  append-only, gap-free, SHA-256 hash-chained audit trail with chain verification.
- Kernel slice 2 (KER-REQ-100…145): per-tenant users, roles and permissions with audited role changes;
  gap-free per-tenant numbering schemes; transactional event outbox with an at-most-once dispatcher, retries and
  dead-letter; gate registry with per-tenant absent-provider modes, fail-closed errors and recorded evaluations;
  electronic signatures (re-verified credentials via a `CredentialVerifier` port, content-hash binding, permanent).
- Kernel slice 3 (KER-REQ-150…161): workflow engine. Definitions are validated, versioned, immutable data; instances are
  pinned to their version; transitions check state, permission, segregation of duties, reason, gates and e-signature,
  then change state, append a permanent history step, audit and publish events in one transaction; refusals are
  audited and change nothing; concurrent transitions are serialised with optimistic version checks.
- Kernel slice 4 (KER-REQ-170…194): due items with reminders (once per offset), overdue notices and escalation;
  in-app inbox and a `Notifier` port that sends title + link only, with retries; workflow states can carry due dates;
  file store port with tenant-prefixed paths, size/type limits, 5-minute signed URLs, confirmed uploads (SHA-256) and
  audited downloads; form engine with schema and data validation, records tied to controlled template versions,
  corrections as new versions, and masking of health-classified fields.
- Kernel slice 5 (KER-REQ-200…202): validated plugin manifests with namespace rules and installed-set checks; `KERNEL_MIGRATIONS_DIR` export for plugin test setups.
- DOC plugin part 1 (`packages/plugins/doc`): manifest; document types and versioned templates (tenant configuration);
  document numbering from per-tenant schemes; structured SOP sections with explicit "Not applicable", stable step numbers,
  optimistic locking and draft-only editing (also enforced in the database); links with withdrawn-target warnings;
  Prepared -> Checked -> Approved for issue on the kernel workflow with segregation of duties and signatures bound to the
  revision content; effective dates, training gate, superseding, withdrawal, generated revision history, revision-due
  dates, retraining flag; events doc.revision.effective / superseded / obsoleted.
- Auth adapter (`packages/adapters/auth`, AUTH-REQ-001…003): Better Auth e-mail/password with tables in our own `auth`
  schema, `CredentialVerifier` re-checking the password at signing, session e-mail mapped to the active tenant user.
- Local prototype app (`apps/web`): Next.js 16 sign-in, master list, SOP section editing, Submit/Check/Approve/Return/
  Withdraw with password e-signatures, signatures and history; demo seed and an end-to-end smoke test. Bound to localhost.
- Kernel and DOC report their migration folders with path.resolve (bundlers tried to bundle `new URL(..., import.meta.url)`).
- UI refresh of the prototype: original design system with light/dark themes (follows the OS, manual Auto/Light/Dark
  toggle), sidebar shell that becomes a top bar on phones, tables that turn into cards, task-first dashboard (My tasks,
  KPI tiles), approval stepper with signer names, section cards, action cards and timelines; redesigned sign-in.
- DOC: `listMyTasks` and `documentStats` (DOC-REQ-098, DOC-REQ-044).
- API reference for every export (`docs/api/kernel.md`, `doc.md`, `auth.md`, `http.md`) with tests that fail on an
  undocumented export (KER-REQ-004); user guide `docs/user-guide/document-control.md`.
- Planning documents: module consolidation, architecture, plugin contract, ADR-0001…0010, DOC requirements and plan.
