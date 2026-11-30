# ADR-0007 — Database host

**Status:** Open (user decision 2026-11-30: decide later). Must be closed before the first build session.

## Fixed requirements (any host must meet all)
- PostgreSQL 16 or later; Row-Level Security; custom roles without BYPASSRLS; SECURITY DEFINER functions; triggers.
- Point-in-time recovery (≥ 7 days) + ability to take logical dumps; restore into a separate instance for quarterly restore tests.
- A transaction-mode connection pooler suitable for serverless (`SET LOCAL` must work).
- A region in Mumbai (ap-south-1) available (ADR-0010), plus the option to create additional instances for dedicated-tenant databases.
- Vendor evidence: SOC 2 Type II and/or ISO 27001 report, DPA, subprocessor list, maintenance notices (ARCHITECTURE §13.1).

## Candidates checked (web search, 2026-11-29)
| Host | Mumbai region | Notes |
|---|---|---|
| Neon | **Not found** (community requests for ap-south-1 only) | Excluded while Mumbai is preferred |
| Supabase | Yes (South Asia, Mumbai, ap-south-1) | Managed Postgres + pooler + PITR (Pro). Use as plain Postgres: no Supabase Auth/Storage/JWT-RLS, to stay portable |
| AWS RDS / Aurora PostgreSQL | Yes (ap-south-1) | Strongest audit evidence (AWS Artifact), RDS Proxy pooler, full control; more operations work |

## Decision criteria
Operations effort for a small team; evidence quality; cost at ~100 users; ease of dedicated-tenant databases; portability (no vendor-specific features in the app).

## Consequences
The app uses only standard Postgres features, so changing the host later is a data migration, not a code change.
