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
- Planning documents: module consolidation, architecture, plugin contract, ADR-0001…0010, DOC requirements and plan.
