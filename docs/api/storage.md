# `@qms/storage` API reference (object storage adapter)

Exported from `packages/adapters/storage/src/index.ts`. Requirement IDs refer to
[docs/requirements/STORAGE.md](../requirements/STORAGE.md). A test fails if an export is missing from this page.

### `supabaseFileStore`
`supabaseFileStore({ url, serviceKey, bucket, fetch? }): FileStore & { ensureBucket() }` — the kernel
[`FileStore`](kernel.md#storegeneratedfile) port over the Supabase Storage REST API (`<url>/storage/v1`), authenticated
with the service-role key (server only):

| Method | Supabase Storage call | Notes |
|---|---|---|
| `put(path, bytes, contentType)` | `POST /object/<bucket>/<path>` (`x-upsert: false`) | never overwrites · STORAGE-REQ-001 |
| `get(path)` | `GET /object/authenticated/<bucket>/<path>` | · STORAGE-REQ-001 |
| `head(path)` | `GET /object/info/<bucket>/<path>` | `null` when missing · STORAGE-REQ-001 |
| `signedDownloadUrl(path, { expiresInSeconds ≤ 300 })` | `POST /object/sign/<bucket>/<path>` | · STORAGE-REQ-002 |
| `signedUploadUrl()` | — | refused for now (provider tokens live 2 h) · STORAGE-REQ-002 |
| `ensureBucket(): "created" \| "exists"` | `GET /bucket/<id>`, `POST /bucket` | creates it private; refuses a public bucket · STORAGE-REQ-003 |

Errors are raised as `Supabase Storage <status>: <message>`.
