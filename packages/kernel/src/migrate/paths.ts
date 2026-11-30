import { fileURLToPath } from "node:url";

/** Folder of the kernel's SQL migrations; plugins apply these before their own. */
export const KERNEL_MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations", import.meta.url));
