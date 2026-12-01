# STORAGE — Object storage adapter: Requirements

**Adapter:** `@qms/storage` (implements the kernel `FileStore` port) · **Status:** Draft, 2026-12-01.
**Sources:** CLAUDE.md (object storage, tenant-prefixed paths, short-lived signed URLs only); ADR-0006 (FileStore port,
provider behind it); KER-REQ-180..184. Provider: Supabase Storage in the project already used for the database
(Mumbai), so files and data stay in one region with one vendor.

| ID | Requirement | Source |
|---|---|---|
| STORAGE-REQ-001 | The server writes, reads and inspects objects in the store with a server-only key; provider errors are raised with status and message; a missing object reads as "not found" | KER-REQ-181, 184 |
| STORAGE-REQ-002 | Browsers only receive signed download links valid for at most 5 minutes. Browser upload links are refused until the provider can issue them with at most 5 minutes validity | CLAUDE.md; KER-REQ-180, 182 |
| STORAGE-REQ-003 | The bucket is private: it is created private, and a public bucket is refused | CLAUDE.md (access only via signed URLs) |
