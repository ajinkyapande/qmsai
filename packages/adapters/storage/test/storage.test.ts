import { describe, expect, it } from "vitest";
import { supabaseFileStore } from "../src/index";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** Fake Supabase Storage: answers by method + path prefix, records calls. */
function fakeSupabase(routes: Record<string, (call: Call) => Response>) {
  const calls: Call[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const call: Call = { url, method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body };
    calls.push(call);
    const path = new URL(url).pathname.replace("/storage/v1", "");
    const key = Object.keys(routes).find((k) => `${call.method} ${path}`.startsWith(k));
    return key ? (routes[key] as (c: Call) => Response)(call) : new Response(JSON.stringify({ message: "not found" }), { status: 404 });
  };
  return { calls, fetch: fetch as typeof globalThis.fetch };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const config = { url: "https://ref.supabase.co", serviceKey: "service-key", bucket: "qms-files" };
const path = "t/tenant-1/doc/revision/rev-1/file-1";

describe('@req("STORAGE-REQ-001") server-side writes and reads in a private bucket', () => {
  it("uploads, reads and inspects objects with the service key", async () => {
    const f = fakeSupabase({
      [`POST /object/qms-files/${path}`]: () => json({ Key: `qms-files/${path}` }),
      [`GET /object/authenticated/qms-files/${path}`]: () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
      [`GET /object/info/qms-files/${path}`]: () => json({ size: 3 }),
    });
    const store = supabaseFileStore({ ...config, fetch: f.fetch });
    await store.put(path, new Uint8Array([1, 2, 3]), "application/pdf");
    expect(f.calls[0]).toMatchObject({
      url: `https://ref.supabase.co/storage/v1/object/qms-files/${path}`,
      method: "POST",
      headers: { Authorization: "Bearer service-key", apikey: "service-key", "Content-Type": "application/pdf", "x-upsert": "false" },
    });
    expect(await store.get(path)).toEqual(new Uint8Array([1, 2, 3]));
    expect(await store.head(path)).toEqual({ size: 3 });
  });

  it("reports missing objects and provider errors", async () => {
    const f = fakeSupabase({
      [`POST /object/qms-files/${path}`]: () => json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, 400),
    });
    const store = supabaseFileStore({ ...config, fetch: f.fetch });
    await expect(store.put(path, new Uint8Array([1]), "application/pdf")).rejects.toThrow("Supabase Storage 400: The resource already exists");
    await expect(store.get(path)).rejects.toThrow("Supabase Storage 404: not found");
    expect(await store.head(path)).toBeNull();
    const plain = fakeSupabase({ [`GET /object/info/`]: () => new Response("gateway down", { status: 502 }) });
    await expect(supabaseFileStore({ ...config, fetch: plain.fetch }).head(path)).rejects.toThrow("Supabase Storage 502: gateway down");
    // Supabase answers 400 "Object not found" on some versions: also "missing".
    const old = fakeSupabase({ [`GET /object/info/`]: () => json({ error: "not_found" }, 400) });
    expect(await supabaseFileStore({ ...config, fetch: old.fetch }).head(path)).toBeNull();
    const odd = fakeSupabase({ [`GET /object/authenticated/`]: () => json({ error: "x" }, 500) });
    await expect(supabaseFileStore({ ...config, fetch: odd.fetch }).get(path)).rejects.toThrow('Supabase Storage 500: {"error":"x"}');
  });

  it("uses the global fetch when none is given", async () => {
    const original = globalThis.fetch;
    const f = fakeSupabase({ [`GET /object/info/`]: () => json({ size: 9 }) });
    globalThis.fetch = f.fetch;
    try {
      expect(await supabaseFileStore(config).head(path)).toEqual({ size: 9 });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('@req("STORAGE-REQ-002") short-lived signed download links only', () => {
  it("signs downloads for at most 5 minutes and refuses browser uploads for now", async () => {
    const f = fakeSupabase({ [`POST /object/sign/qms-files/${path}`]: () => json({ signedURL: `/object/sign/qms-files/${path}?token=abc` }) });
    const store = supabaseFileStore({ ...config, fetch: f.fetch });
    expect(await store.signedDownloadUrl(path, { expiresInSeconds: 300 })).toBe(`https://ref.supabase.co/storage/v1/object/sign/qms-files/${path}?token=abc`);
    expect(JSON.parse(String(f.calls[0]?.body))).toEqual({ expiresIn: 300 });
    await expect(store.signedDownloadUrl(path, { expiresInSeconds: 301 })).rejects.toThrow(/at most 300 seconds/);
    await expect(store.signedUploadUrl(path, { contentType: "application/pdf", size: 1, expiresInSeconds: 300 })).rejects.toThrow(/browser uploads are not enabled/);
    const missing = fakeSupabase({});
    await expect(supabaseFileStore({ ...config, fetch: missing.fetch }).signedDownloadUrl(path, { expiresInSeconds: 60 })).rejects.toThrow("Supabase Storage 404");
  });
});

describe('@req("STORAGE-REQ-003") private bucket', () => {
  it("creates the bucket as private once, and accepts an existing one", async () => {
    let exists = false;
    const f = fakeSupabase({
      "GET /bucket/qms-files": () => (exists ? json({ id: "qms-files", public: false }) : json({ message: "Bucket not found" }, 404)),
      "POST /bucket": () => {
        exists = true;
        return json({ name: "qms-files" });
      },
    });
    const store = supabaseFileStore({ ...config, fetch: f.fetch });
    expect(await store.ensureBucket()).toBe("created");
    expect(JSON.parse(String(f.calls.find((c) => c.method === "POST")?.body))).toEqual({ id: "qms-files", name: "qms-files", public: false });
    expect(await store.ensureBucket()).toBe("exists");
  });

  it("reports a failed bucket creation", async () => {
    const f = fakeSupabase({ "GET /bucket/qms-files": () => json({ message: "Bucket not found" }, 404), "POST /bucket": () => json({ message: "quota exceeded" }, 403) });
    await expect(supabaseFileStore({ ...config, fetch: f.fetch }).ensureBucket()).rejects.toThrow("Supabase Storage 403: quota exceeded");
  });

  it("refuses a public bucket", async () => {
    const f = fakeSupabase({ "GET /bucket/qms-files": () => json({ id: "qms-files", public: true }) });
    await expect(supabaseFileStore({ ...config, fetch: f.fetch }).ensureBucket()).rejects.toThrow(/is public/);
  });
});
