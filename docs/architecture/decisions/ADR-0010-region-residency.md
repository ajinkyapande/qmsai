# ADR-0010 — Region and data residency

**Status:** Open (user decision 2026-11-30: residency is not a requirement yet; prefer Mumbai, keep configurable). Question **Q-054** sent to Regulatory/Legal.

## Current approach
- Default deployment: Vercel functions in **bom1 (Mumbai)**; database in **ap-south-1**; private Blob store in **bom1**; Vercel Workflow run state pinned to the function region (5.x).
- Data that may leave the region: e-mail notifications (title + link only); Vercel Workflow hook records (iad1 by default, so hook tokens hold no record content); error-tracking events (scrubbed of record content); build artefacts (code only).
- Region is a **deployment-level** setting. A tenant needing another region (e.g. an EU customer) gets a separate deployment + database using the same code, via tenant routing (ADR-0008).

## To decide when Q-054 is answered
- Whether India residency is mandatory (DPDP Act 2023, customer contracts) and whether any metadata may leave India.
- Whether strict residency rules out specific services (e-mail provider, error tracking) or needs India-hosted alternatives.
