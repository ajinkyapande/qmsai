import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Folder of the kernel's SQL migrations; plugins apply these before their own.
 * (path.resolve instead of `new URL(..., import.meta.url)`, which bundlers try to bundle as an asset.)
 */
export const KERNEL_MIGRATIONS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../migrations");
