import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import { appendAuditEvent } from "../audit/append";

/** Port for the object store (private Vercel Blob store, or S3), ADR-0006. */
export interface FileStore {
  signedUploadUrl(path: string, options: { contentType: string; size: number; expiresInSeconds: number }): Promise<string>;
  signedDownloadUrl(path: string, options: { expiresInSeconds: number }): Promise<string>;
  head(path: string): Promise<{ size: number } | null>;
  /** Server-side write of a generated file (KER-REQ-184). */
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Server-side read; throws when the object does not exist. */
  get(path: string): Promise<Uint8Array>;
}

export interface FilePolicy {
  maxBytes: number;
  allowedContentTypes: string[];
}

/** Signed URLs live at most 5 minutes (KER-REQ-180, 182). */
export const SIGNED_URL_SECONDS = 300;

const PathPart = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/i, "only letters, digits, '.', '_' and '-' are allowed");
const UploadRequest = z.object({
  plugin: PathPart,
  recordType: PathPart,
  recordId: PathPart,
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1),
  size: z.number().int(),
});

export type UploadRequestInput = z.input<typeof UploadRequest>;

/** Creates a pending file record and returns a short-lived signed upload URL (KER-REQ-180). */
export async function requestUpload(
  client: pg.ClientBase,
  store: FileStore,
  policy: FilePolicy,
  input: UploadRequestInput,
): Promise<{ fileId: string; path: string; uploadUrl: string; expiresInSeconds: number }> {
  const r = UploadRequest.parse(input);
  if (!policy.allowedContentTypes.includes(r.contentType)) throw new Error(`content type ${r.contentType} is not allowed`);
  if (r.size < 1 || r.size > policy.maxBytes) throw new Error(`file size must be between 1 and ${policy.maxBytes} bytes`);
  const tenant = await client.query<{ id: string }>(`SELECT kernel.current_tenant_id() AS id`);
  const fileId = randomUUID();
  const path = `t/${(tenant.rows as [{ id: string }])[0].id}/${r.plugin}/${r.recordType}/${r.recordId}/${fileId}`;
  await client.query(
    `INSERT INTO kernel.file_object (tenant_id, id, path, plugin, record_type, record_id, file_name, content_type, size, uploaded_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, NULLIF(current_setting('app.user_id', true), '')::uuid)`,
    [fileId, path, r.plugin, r.recordType, r.recordId, r.fileName, r.contentType, r.size],
  );
  const uploadUrl = await store.signedUploadUrl(path, {
    contentType: r.contentType,
    size: r.size,
    expiresInSeconds: SIGNED_URL_SECONDS,
  });
  return { fileId, path, uploadUrl, expiresInSeconds: SIGNED_URL_SECONDS };
}

/** Marks an upload as stored once the object exists with the declared size; records the SHA-256 (KER-REQ-181). */
export async function confirmUpload(client: pg.ClientBase, store: FileStore, input: { fileId: string; sha256: string }): Promise<void> {
  const { rows } = await client.query<{ path: string; size: string; status: string }>(
    `SELECT path, size, status FROM kernel.file_object WHERE id = $1 FOR UPDATE`,
    [input.fileId],
  );
  const file = rows[0];
  if (file === undefined) throw new Error(`unknown file ${input.fileId}`);
  if (file.status !== "pending") throw new Error(`file ${input.fileId} is not pending`);
  if (!/^[0-9a-f]{64}$/.test(input.sha256)) throw new Error("sha256 must be 64 lowercase hex characters");
  const head = await store.head(file.path);
  if (head === null) throw new Error(`file ${input.fileId} was not found in the store`);
  if (head.size !== Number(file.size)) throw new Error(`stored size ${head.size} differs from declared size ${file.size}`);
  await client.query(`UPDATE kernel.file_object SET status = 'stored', sha256 = $2, stored_at = now() WHERE id = $1`, [
    input.fileId,
    input.sha256,
  ]);
  await appendAuditEvent(client, {
    action: "kernel.file.stored",
    recordType: "kernel.file",
    recordId: input.fileId,
    after: { path: file.path, size: Number(file.size), sha256: input.sha256 },
  });
}

/** Issues a short-lived download URL for a stored file of the current tenant; audited (KER-REQ-182). */
export async function requestDownload(
  client: pg.ClientBase,
  store: FileStore,
  fileId: string,
): Promise<{ url: string; expiresInSeconds: number; fileName: string }> {
  const { rows } = await client.query<{ path: string; status: string; file_name: string }>(
    `SELECT path, status, file_name FROM kernel.file_object WHERE id = $1`,
    [fileId],
  );
  const file = rows[0];
  if (file === undefined) throw new Error(`unknown file ${fileId}`);
  if (file.status !== "stored") throw new Error(`file ${fileId} is not stored yet`);
  const url = await store.signedDownloadUrl(file.path, { expiresInSeconds: SIGNED_URL_SECONDS });
  await appendAuditEvent(client, { action: "kernel.file.downloaded", recordType: "kernel.file", recordId: fileId });
  return { url, expiresInSeconds: SIGNED_URL_SECONDS, fileName: file.file_name };
}

const GeneratedFile = UploadRequest.omit({ size: true });

/**
 * Stores a file the system generated itself (e.g. an approved PDF): written by the server, hashed, recorded under the
 * tenant path and audited (KER-REQ-184). Returns the file id and SHA-256.
 */
export async function storeGeneratedFile(
  client: pg.ClientBase,
  store: FileStore,
  input: z.input<typeof GeneratedFile>,
  bytes: Uint8Array,
): Promise<{ fileId: string; sha256: string }> {
  const r = GeneratedFile.parse(input);
  if (bytes.length === 0) throw new Error("a generated file cannot be empty");
  const tenant = await client.query<{ id: string }>(`SELECT kernel.current_tenant_id() AS id`);
  const fileId = randomUUID();
  const path = `t/${(tenant.rows as [{ id: string }])[0].id}/${r.plugin}/${r.recordType}/${r.recordId}/${fileId}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await store.put(path, bytes, r.contentType);
  await client.query(
    `INSERT INTO kernel.file_object (tenant_id, id, path, plugin, record_type, record_id, file_name, content_type, size, sha256, status, stored_at, uploaded_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, 'stored', now(), NULLIF(current_setting('app.user_id', true), '')::uuid)`,
    [fileId, path, r.plugin, r.recordType, r.recordId, r.fileName, r.contentType, bytes.length, sha256],
  );
  await appendAuditEvent(client, { action: "kernel.file.generated", recordType: "kernel.file", recordId: fileId, after: { path, size: bytes.length, sha256 } });
  return { fileId, sha256 };
}

/**
 * Reads a stored file of the current tenant and checks it against its recorded SHA-256, so a changed object is never
 * served silently (KER-REQ-184). Audited.
 */
export async function readStoredFile(client: pg.ClientBase, store: FileStore, fileId: string): Promise<Uint8Array> {
  const { rows } = await client.query<{ path: string; status: string; sha256: string | null }>(
    `SELECT path, status, sha256 FROM kernel.file_object WHERE id = $1`,
    [fileId],
  );
  const file = rows[0];
  if (file === undefined) throw new Error(`unknown file ${fileId}`);
  if (file.status !== "stored") throw new Error(`file ${fileId} is not stored yet`);
  const bytes = await store.get(file.path);
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== file.sha256) throw new Error(`integrity check failed for file ${fileId}: stored content was changed`);
  await appendAuditEvent(client, { action: "kernel.file.read", recordType: "kernel.file", recordId: fileId });
  return bytes;
}
