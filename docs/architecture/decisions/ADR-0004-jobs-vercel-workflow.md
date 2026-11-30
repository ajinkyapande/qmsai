# ADR-0004 — Durable jobs: Vercel Workflow + Vercel Cron

**Status:** Accepted, with a pre-adoption check (2026-11-30)

## Decision
- **Vercel Cron** triggers idempotent route handlers on a schedule: due-scan, outbox safety net, audit-chain verification, backups/exports schedule.
- **Vercel Workflow** (Workflow SDK 5.x or later) runs multi-step, retryable or long jobs: event delivery, binder compilation, exports, e-mail batches, ERP ingestion processing.
- Each run's state is pinned to the region of the function that starts it (deploy functions in the chosen region, ADR-0010).
- Workflow inputs carry **IDs only** (tenant id, record ids), never record content.
- Every step is idempotent, keyed by business ids.

## Why
- Native to the platform: no extra vendor, no servers, retries, durable sleep and observability.
- The 5.x line lets run state live in a chosen region (Vercel changelog "Configure where run state lives in Vercel Workflows"). Hook records default to iad1, so hook tokens must never contain record content.

## Pre-adoption check (first build session)
- Confirm GA status and pricing (GA was reported in April 2026 by a secondary source; confirm in Vercel's changelog).
- Confirm that region pinning supports bom1.
- If either fails, use the fallback below.

## Alternatives considered
- **Inngest:** mature durable functions, but an extra vendor; event and step data are stored on its platform.
- **QStash:** simple queue/schedules, but less workflow structure.
- Fallback: keep the outbox (ADR-0003) as the queue and drive it from Cron in small batches. This is slower but needs no extra vendor.

## Consequences
- Jobs are wrapped behind a small kernel `Jobs` interface, so the engine can be swapped.
- Job runs are recorded in `kernel.job_run` for evidence (who/what/when/result).
