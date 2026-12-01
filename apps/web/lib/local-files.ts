// PROTOTYPE: local-development stand-in for object storage (apps/web/.files.local, git-ignored). Production uses
// Supabase Storage (@qms/storage). Same FileStore port, so the tested packages behave the same.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FileStore } from "@qms/kernel";

export function localFileStore(root = path.resolve(".files.local")): FileStore {
  const full = (p: string) => {
    const target = path.resolve(root, p);
    if (!target.startsWith(root + path.sep)) throw new Error("path outside the local store");
    return target;
  };
  return {
    async put(p, bytes) {
      const target = full(p);
      if (existsSync(target)) throw new Error("object already exists");
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, bytes);
    },
    async get(p) {
      return new Uint8Array(readFileSync(full(p)));
    },
    async head(p) {
      return existsSync(full(p)) ? { size: statSync(full(p)).size } : null;
    },
    async signedDownloadUrl() {
      throw new Error("the local store serves files through the app only");
    },
    async signedUploadUrl() {
      throw new Error("browser uploads are not enabled yet");
    },
  };
}
