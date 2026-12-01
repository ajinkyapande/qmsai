import type { FileStore } from "@qms/kernel";

export interface SupabaseStoreConfig {
  /** Project URL, e.g. https://<ref>.supabase.co */
  url: string;
  /** Service-role key: server-side only, never sent to browsers. */
  serviceKey: string;
  bucket: string;
  fetch?: typeof fetch;
}

const MAX_SIGNED_SECONDS = 300;

/**
 * Kernel FileStore over Supabase Storage (STORAGE-REQ-001..003): a private bucket written and read by the server with
 * the service key; browsers only ever get download links valid for at most 5 minutes.
 */
export function supabaseFileStore(config: SupabaseStoreConfig): FileStore & { ensureBucket(): Promise<"created" | "exists"> } {
  const base = `${config.url.replace(/\/$/, "")}/storage/v1`;
  const auth = { Authorization: `Bearer ${config.serviceKey}`, apikey: config.serviceKey };
  const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
  const call = async (method: string, path: string, init: { headers?: Record<string, string>; body?: RequestInit["body"] } = {}) => {
    const doFetch = config.fetch ?? globalThis.fetch;
    return doFetch(`${base}${path}`, { method, headers: { ...auth, ...init.headers }, ...(init.body === undefined ? {} : { body: init.body }) });
  };
  const fail = async (response: Response): Promise<never> => {
    const raw = await response.text();
    let detail = raw;
    try {
      detail = (JSON.parse(raw) as { message?: string }).message ?? raw;
    } catch {
      // Not JSON: keep the raw text.
    }
    throw new Error(`Supabase Storage ${response.status}: ${detail}`);
  };
  const object = (p: string) => `${config.bucket}/${encodePath(p)}`;

  return {
    async put(path, bytes, contentType) {
      const r = await call("POST", `/object/${object(path)}`, { headers: { "Content-Type": contentType, "x-upsert": "false" }, body: bytes as unknown as RequestInit["body"] });
      if (!r.ok) await fail(r);
    },
    async get(path) {
      const r = await call("GET", `/object/authenticated/${object(path)}`);
      if (!r.ok) await fail(r);
      return new Uint8Array(await r.arrayBuffer());
    },
    async head(path) {
      const r = await call("GET", `/object/info/${object(path)}`);
      if (r.status === 404 || r.status === 400) return null;
      if (!r.ok) await fail(r);
      return { size: Number(((await r.json()) as { size: number }).size) };
    },
    async signedDownloadUrl(path, options) {
      if (options.expiresInSeconds > MAX_SIGNED_SECONDS) throw new Error(`signed links may live at most ${MAX_SIGNED_SECONDS} seconds`);
      const r = await call("POST", `/object/sign/${object(path)}`, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: options.expiresInSeconds }),
      });
      if (!r.ok) await fail(r);
      return `${base}${((await r.json()) as { signedURL: string }).signedURL}`;
    },
    async signedUploadUrl() {
      // Supabase upload tokens live 2 hours; KER-REQ-180 allows 5 minutes. No feature needs browser uploads yet.
      throw new Error("browser uploads are not enabled for this store yet");
    },
    async ensureBucket() {
      const existing = await call("GET", `/bucket/${encodeURIComponent(config.bucket)}`);
      if (existing.ok) {
        if (((await existing.json()) as { public: boolean }).public) throw new Error(`bucket ${config.bucket} is public; files must be private`);
        return "exists";
      }
      const r = await call("POST", "/bucket", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: config.bucket, name: config.bucket, public: false }),
      });
      if (!r.ok) await fail(r);
      return "created";
    },
  };
}
