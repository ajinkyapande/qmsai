# Requirements Traceability Matrix

ISO clause → requirement → test → result. **Hand-maintained for now**; an RTM generator that reads `@req(...)` tags from the tests and fails CI on untested MVP requirements is planned (kernel plan).
Last run: 2026-11-30, `packages/kernel`: 8 test files, 42 tests passed, coverage 100% statements/branches/functions/lines.

| Requirement | ISO / source | Test file(s) | Result |
|---|---|---|---|
| KER-REQ-001 Pinned versions, lockfile | 4.1.6 | test/build-rules.test.ts | Pass |
| KER-REQ-002 100% coverage gate | CLAUDE.md | test/build-rules.test.ts; vitest.config.ts thresholds | Pass |
| KER-REQ-003 Import boundaries | CLAUDE.md rule 1 | test/boundaries.test.ts | Pass |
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
