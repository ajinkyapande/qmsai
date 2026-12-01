import { appendAuditEvent, storeGeneratedFile, type FileStore } from "@qms/kernel";
import type pg from "pg";
import { getRevision } from "./documents";
import { requireDocPermission } from "./permissions";

/** Largest file accepted for a file-based document (fits a serverless request body). */
export const MAX_DOCUMENT_FILE_BYTES = 20 * 1024 * 1024;

/**
 * Attaches the PDF of a file-based document's draft revision (DOC-REQ-013): drawings, external documents, legacy scans.
 * Stored with its SHA-256 through the kernel; replaces an earlier file of the same draft. Signatures later bind to the
 * file's hash. Needs doc.revision.author for the document. Audited.
 */
export async function attachRevisionFile(
  client: pg.ClientBase,
  store: FileStore,
  input: { revisionId: string; fileName: string; contentType: string; bytes: Uint8Array },
): Promise<{ fileId: string; sha256: string }> {
  const rev = await getRevision(client, input.revisionId, true);
  await requireDocPermission(client, "doc.revision.author", { typeCode: rev.typeCode, department: rev.department });
  if (rev.authoringMode !== "file") throw new Error("this document is written in the app; it has no file");
  if (rev.status !== "draft") throw new Error("only a draft revision can get a new file");
  if (input.contentType !== "application/pdf") throw new Error("only PDF files can be attached for now");
  if (input.bytes.length > MAX_DOCUMENT_FILE_BYTES) throw new Error("the file must be at most 20 MB");
  if (new TextDecoder().decode(input.bytes.slice(0, 5)) !== "%PDF-") throw new Error("the file is not a PDF");
  const stored = await storeGeneratedFile(
    client,
    store,
    { plugin: "doc", recordType: "revision-source", recordId: rev.revisionId, fileName: input.fileName, contentType: input.contentType },
    input.bytes,
  );
  await client.query(`UPDATE doc.revision SET source_file_id = $2, source_sha256 = $3, lock_version = lock_version + 1 WHERE id = $1`, [
    rev.revisionId,
    stored.fileId,
    stored.sha256,
  ]);
  await appendAuditEvent(client, {
    action: "doc.revision.file_attached",
    recordType: "doc.revision",
    recordId: rev.revisionId,
    recordVersion: rev.revisionNo,
    after: { fileName: input.fileName, size: input.bytes.length, sha256: stored.sha256 },
  });
  return stored;
}
