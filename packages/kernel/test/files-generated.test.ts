import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readStoredFile, storeGeneratedFile, type FileStore } from "../src/files/files";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

function bytesStore() {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const store: FileStore = {
    signedUploadUrl: async () => Promise.reject(new Error("not used here")),
    signedDownloadUrl: async () => Promise.reject(new Error("not used here")),
    head: async (path) => (objects.has(path) ? { size: (objects.get(path) as { bytes: Uint8Array }).bytes.length } : null),
    put: async (path, bytes, contentType) => void objects.set(path, { bytes, contentType }),
    get: async (path) => {
      const o = objects.get(path);
      if (o === undefined) throw new Error("object not found");
      return o.bytes;
    },
  };
  return { store, objects };
}

const meta = { plugin: "doc", recordType: "revision", recordId: "rev-1", fileName: "RGI-SOP-QA-001 Rev 00.pdf", contentType: "application/pdf" };
const pdf = new TextEncoder().encode("%PDF-1.7 example");
const sha = createHash("sha256").update(pdf).digest("hex");

describe('@req("KER-REQ-184") server-generated files', () => {
  it("writes, hashes, records and audits a generated file under the tenant path, and reads it back", async () => {
    const tenantId = await createTenant(admin);
    const m = bytesStore();
    const stored = await withTenant(app, { tenantId }, (c) => storeGeneratedFile(c, m.store, meta, pdf));
    expect(stored.sha256).toBe(sha);
    const path = `t/${tenantId}/doc/revision/rev-1/${stored.fileId}`;
    expect(m.objects.get(path)).toEqual({ bytes: pdf, contentType: "application/pdf" });
    const { rows } = await admin.query(`SELECT status, size, sha256, file_name FROM kernel.file_object WHERE id = $1`, [stored.fileId]);
    expect(rows[0]).toEqual({ status: "stored", size: String(pdf.length), sha256: sha, file_name: meta.fileName });
    expect(await withTenant(app, { tenantId }, (c) => readStoredFile(c, m.store, stored.fileId))).toEqual(pdf);
    const audit = await admin.query(`SELECT action FROM kernel.audit_event WHERE tenant_id = $1 AND record_id = $2 ORDER BY seq`, [tenantId, stored.fileId]);
    expect(audit.rows.map((r) => r.action)).toEqual(["kernel.file.generated", "kernel.file.read"]);
  });

  it("detects a changed object instead of serving it, and refuses empty files, bad paths and other tenants", async () => {
    const tenantId = await createTenant(admin);
    const m = bytesStore();
    const stored = await withTenant(app, { tenantId }, (c) => storeGeneratedFile(c, m.store, meta, pdf));
    const path = `t/${tenantId}/doc/revision/rev-1/${stored.fileId}`;
    m.objects.set(path, { bytes: new TextEncoder().encode("%PDF-1.7 tampered"), contentType: "application/pdf" });
    await expect(withTenant(app, { tenantId }, (c) => readStoredFile(c, m.store, stored.fileId))).rejects.toThrow(/integrity check failed/);
    await expect(withTenant(app, { tenantId }, (c) => storeGeneratedFile(c, m.store, meta, new Uint8Array()))).rejects.toThrow(/empty/);
    await expect(withTenant(app, { tenantId }, (c) => storeGeneratedFile(c, m.store, { ...meta, recordId: "../x" }, pdf))).rejects.toThrow();
    const other = await createTenant(admin);
    await expect(withTenant(app, { tenantId: other }, (c) => readStoredFile(c, m.store, stored.fileId))).rejects.toThrow(/unknown file/);
  });

  it("refuses files that were never stored", async () => {
    const tenantId = await createTenant(admin);
    const m = bytesStore();
    const { requestUpload } = await import("../src/files/files");
    const pending = await withTenant(app, { tenantId }, (c) =>
      requestUpload(c, { ...m.store, signedUploadUrl: async () => "https://x" }, { maxBytes: 10, allowedContentTypes: ["application/pdf"] }, { ...meta, size: 5 }),
    );
    await expect(withTenant(app, { tenantId }, (c) => readStoredFile(c, m.store, pending.fileId))).rejects.toThrow(/not stored/);
  });
});
