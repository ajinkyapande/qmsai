# ADR-0001 — ORM and migrations: Drizzle ORM + SQL migrations

**Status:** Accepted (2026-11-30) · **Deciders:** product owner · **Context:** CLAUDE.md requires a typed ORM + SQL migrations, RLS on every tenant table, `SET LOCAL app.tenant_id` per transaction.

## Decision
Use **Drizzle ORM** for typed queries and **hand-reviewed SQL migration files** (generated drafts allowed, then edited) for schema, RLS policies, grants, triggers and functions.

## Why
- Thin mapping over SQL: transactions are explicit, so `withTenant()` can run `SET LOCAL` first in every transaction.
- RLS, `FORCE ROW LEVEL SECURITY`, grants and the audit `SECURITY DEFINER` function are plain SQL in migrations and visible in review. This is important for validation.
- No separate query-engine binary, so serverless cold starts stay small.
- Works with any Postgres host and with transaction-mode poolers.

## Alternatives considered
- **Prisma:** mature, but RLS + per-transaction settings are awkward (needs extensions/raw SQL in every transaction), and it has a heavier runtime.
- **Kysely:** a good query builder, but less schema tooling.

## Consequences
- Developers write some raw SQL (policies, triggers). That is intended.
- The exact version is pinned at the first build session and recorded here.
