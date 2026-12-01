import { describe, expect, it } from "vitest";
import { confirmUpload, requestDownload, requestUpload, type FilePolicy, type FileStore } from "../src/files/files";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

/** In-memory stand-in for the object store (Vercel Blob / S3 behind the same port). */
function memoryStore() {
  const objects = new Map<string, number>();
  const issued: { op: string; path: string; ttl: number }[] = [];
  const store: FileStore = {
    signedUploadUrl: async (path, o) => {
      issued.push({ op: "put", path, ttl: o.expiresInSeconds });
      return `https://store.example/${path}?op=put&ttl=${o.expiresInSeconds}`;
    },
    signedDownloadUrl: async (path, o) => {
      issued.push({ op: "get", path, ttl: o.expiresInSeconds });
      return `https://store.example/${path}?op=get&ttl=${o.expiresInSeconds}`;
    },
    head: async (path) => (objects.has(path) ? { size: objects.get(path) as number } : null),
    // Server-side writes are covered in files-generated.test.ts.
    put: async () => Promise.reject(new Error("not used here")),
    get: async () => Promise.reject(new Error("not used here")),
  };
  return { store, objects, issued };
}

const policy: FilePolicy = { maxBytes: 10_000_000, allowedContentTypes: ["application/pdf", "image/png"] };
const upload = { plugin: "doc", recordType: "revision", recordId: "rev-1", fileName: "SCM-007 signed.pdf", contentType: "application/pdf", size: 1234 };
const SHA = "a".repeat(64);

describe('@req("KER-REQ-180") upload requests', () => {
  it("creates a pending record under a tenant-prefixed path and returns a short-lived URL", async () => {
    const tenantId = await createTenant(admin);
    const m = memoryStore();
    const r = await withTenant(app, { tenantId }, (c) => requestUpload(c, m.store, policy, upload));
    expect(r.path).toBe(`t/${tenantId}/doc/revision/rev-1/${r.fileId}`);
    expect(r).toMatchObject({ expiresInSeconds: 300, uploadUrl: `https://store.example/${r.path}?op=put&ttl=300` });
    const { rows } = await admin.query(`SELECT status, file_name, size FROM kernel.file_object WHERE id = $1`, [r.fileId]);
    expect(rows[0]).toEqual({ status: "pending", file_name: "SCM-007 signed.pdf", size: "1234" });
  });

  it("rejects disallowed types, empty or too large files, and unsafe path parts", async () => {
    const tenantId = await createTenant(admin);
    const m = memoryStore();
    const cases: [object, RegExp][] = [
      [{ contentType: "application/x-msdownload" }, /content type/],
      [{ size: 0 }, /size/],
      [{ size: 10_000_001 }, /size/],
      [{ recordId: "../../other-tenant" }, /recordId/],
      [{ plugin: "Doc!" }, /plugin/],
    ];
    for (const [change, error] of cases) {
      await expect(withTenant(app, { tenantId }, (c) => requestUpload(c, m.store, policy, { ...upload, ...change }))).rejects.toThrow(error);
    }
  });
});

describe('@req("KER-REQ-181") upload confirmation', () => {
  it("needs the object with the declared size, records the SHA-256 and audits", async () => {
    const tenantId = await createTenant(admin);
    const m = memoryStore();
    const r = await withTenant(app, { tenantId }, (c) => requestUpload(c, m.store, policy, upload));
    const confirm = (sha256: string) => withTenant(app, { tenantId }, (c) => confirmUpload(c, m.store, { fileId: r.fileId, sha256 }));
    await expect(confirm(SHA)).rejects.toThrow(/not found in the store/);
    m.objects.set(r.path, 999);
    await expect(confirm(SHA)).rejects.toThrow(/size/);
    m.objects.set(r.path, 1234);
    await expect(confirm("not-a-hash")).rejects.toThrow(/sha256/);
    await confirm(SHA);
    await expect(confirm(SHA)).rejects.toThrow(/not pending/);
    const { rows } = await admin.query(`SELECT status, sha256 FROM kernel.file_object WHERE id = $1`, [r.fileId]);
    expect(rows[0]).toEqual({ status: "stored", sha256: SHA });
    const audit = await admin.query(
      `SELECT action, record_id FROM kernel.audit_event WHERE tenant_id = $1 AND action LIKE 'kernel.file.%'`,
      [tenantId],
    );
    expect(audit.rows).toEqual([{ action: "kernel.file.stored", record_id: r.fileId }]);
  });

  it("fails for an unknown file", async () => {
    const tenantId = await createTenant(admin);
    const m = memoryStore();
    await expect(
      withTenant(app, { tenantId }, (c) => confirmUpload(c, m.store, { fileId: "55555555-5555-4555-8555-555555555555", sha256: SHA })),
    ).rejects.toThrow(/unknown file/);
  });
});

describe('@req("KER-REQ-182") downloads', () => {
  it("issues short-lived URLs for stored files of the current tenant only, and audits each download", async () => {
    const [a, b] = [await createTenant(admin), await createTenant(admin)];
    const m = memoryStore();
    const r = await withTenant(app, { tenantId: a }, (c) => requestUpload(c, m.store, policy, upload));
    await expect(withTenant(app, { tenantId: a }, (c) => requestDownload(c, m.store, r.fileId))).rejects.toThrow(/not stored/);
    m.objects.set(r.path, 1234);
    await withTenant(app, { tenantId: a }, (c) => confirmUpload(c, m.store, { fileId: r.fileId, sha256: SHA }));
    const d = await withTenant(app, { tenantId: a }, (c) => requestDownload(c, m.store, r.fileId));
    expect(d).toEqual({ url: `https://store.example/${r.path}?op=get&ttl=300`, expiresInSeconds: 300, fileName: "SCM-007 signed.pdf" });
    await expect(withTenant(app, { tenantId: b }, (c) => requestDownload(c, m.store, r.fileId))).rejects.toThrow(/unknown file/);
    const audit = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.file.downloaded'`, [a]);
    expect(audit.rows).toHaveLength(1);
    expect(m.issued.every((i) => i.ttl <= 300)).toBe(true);
  });
});

describe('@req("KER-REQ-183") files cannot be deleted by the application', () => {
  it("has no DELETE right on file records", async () => {
    const tenantId = await createTenant(admin);
    const m = memoryStore();
    await withTenant(app, { tenantId }, (c) => requestUpload(c, m.store, policy, upload));
    await expect(withTenant(app, { tenantId }, (c) => c.query(`DELETE FROM kernel.file_object`))).rejects.toThrow(/permission denied/);
  });
});
