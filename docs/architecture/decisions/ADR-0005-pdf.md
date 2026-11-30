# ADR-0005 — PDF generation: @react-pdf/renderer + pdf-lib

**Status:** Accepted (2026-11-30)

## Decision
- Render controlled documents and records (e.g. the RGI SOP layout: header block, 14 sections, signature footer, form number) with **@react-pdf/renderer** from structured data.
- Merge, stamp (watermarks such as "OBSOLETE" / "UNCONTROLLED WHEN PRINTED", page numbering across binders) and attach manifests with **pdf-lib**.

## Why
- Pure JavaScript: runs in serverless functions without a headless browser (no Chromium binary size or cold-start cost).
- Layout is defined in code from structured data, giving deterministic output for the same input. A rendered PDF's hash is stored with the record.

## Alternatives considered
- **Headless Chromium (Puppeteer + serverless Chromium):** best HTML fidelity, but large binary, slow cold starts and memory limits.
- **External PDF API:** an extra vendor with document content leaving our platform.

## Consequences
- Rich-text content (SOP procedure steps) must map to the react-pdf components. Supported formatting is restricted to what the renderer handles (headings, lists, tables, bold/italic, images).
- Large binders are built in chunks inside a workflow (ARCHITECTURE §3).
