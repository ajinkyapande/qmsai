# ADR-0003 — Event bus: transactional outbox in Postgres

**Status:** Accepted (2026-11-30)

## Decision
Domain events are inserted into `kernel.outbox` **in the same transaction** as the state change. A dispatcher delivers them to subscribers. The dispatcher is started after commit and backed by a Vercel Cron safety-net scan, and it runs each subscriber as a durable workflow step (ADR-0004). Subscribers are idempotent, using `kernel.inbox(subscriber, event_id)`.

## Why
- No lost events (commit without publish) and no phantom events (publish without commit).
- No additional infrastructure or vendor; the events stay with the tenant data (same region, same RLS, same backups).
- Volume is small (~100 users).

## Alternatives considered
- **Inngest / QStash events as the bus:** an extra vendor, with event payloads stored outside our DB. Delivery to the vendor could still fail after commit unless an outbox is used anyway.
- **Postgres LISTEN/NOTIFY:** needs long-lived connections, so it is not suitable for serverless.

## Consequences
- An outbox cleanup policy is needed: delivered events are kept per retention class, as they also serve as evidence.
- Ordering is guaranteed only per record (PLUGIN_CONTRACT §4).
