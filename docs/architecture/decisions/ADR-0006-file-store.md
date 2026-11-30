# ADR-0006 — File store: Vercel Blob (private store) behind a FileStore port

**Status:** Accepted (2026-11-30)

## Decision
- Store files in a **private Vercel Blob store** created in the deployment's region (bom1 preferred), accessed only through the kernel `FileStore` port.
- Paths: `t/<tenant_id>/<plugin>/<record_type>/<record_id>/<file_uuid>`.
- Reads and uploads use **short-lived signed URLs** (≤ 5 minutes, one operation per URL), issued only after an RLS-checked lookup of the file record.
- SHA-256 is stored per file.

## Why
- Private storage and signed URLs became generally available in June 2026 (Vercel changelog). Store region is selectable at creation (Vercel changelog "Vercel Blob now available in all Vercel Regions").
- Fewer vendors to qualify; native to the platform.

## Alternatives considered
- **AWS S3 (ap-south-1)** with presigned URLs, object versioning and Object Lock: richer retention controls. Kept as the drop-in implementation of the same port. Choose it if WORM retention or a non-Vercel deployment is needed.

## Consequences
- Backups: daily copy of new/changed objects to a second location (ARCHITECTURE §12).
- Files are never overwritten: a new version is a new object; deletion happens only through a retention disposition record.
