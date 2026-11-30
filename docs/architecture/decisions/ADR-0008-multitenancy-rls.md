# ADR-0008 — Multi-tenancy: shared schema + Row-Level Security (confirmed)

**Status:** Accepted (2026-11-30). Confirms CLAUDE.md.

## Decision
- One database, shared schema, `tenant_id NOT NULL` on every tenant-owned table, RLS enabled **and forced** with a tenant policy, runtime role `qms_app` without BYPASSRLS and not the table owner.
- Tenant context is set only by `SET LOCAL app.tenant_id` inside a transaction. A missing context errors (fail closed).
- A `tenant_routing` table maps tenants to database connections, so a large tenant can move to a dedicated database without code changes.

## Why
- At ~100 users, database-per-tenant multiplies migrations, backups, monitoring and validation effort.
- RLS gives a database-enforced boundary that does not depend on every query being written correctly.

## Alternatives considered
- **Schema per tenant:** migration fan-out and connection pooling issues.
- **Database per tenant:** strongest isolation, highest cost and operations effort. Remains available per tenant via routing.

## Consequences
- The isolation test suite is mandatory in CI (ARCHITECTURE §5.3), including a schema guard that fails on a tenant table without RLS.
- Cross-tenant jobs iterate tenants and open one tenant-scoped transaction each.
