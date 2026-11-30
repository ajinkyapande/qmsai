import type pg from "pg";
import { z } from "zod";

const Uuid = z.uuid();

export interface TenantContext {
  tenantId: string;
  userId?: string;
}

/**
 * Runs `fn` in one transaction with the tenant (and user) set for that transaction only
 * (`set_config(..., true)` = `SET LOCAL`). Commits on success, rolls back and rethrows on error.
 * KER-REQ-012. Every tenant-scoped database access must go through this helper.
 */
export async function withTenant<T>(
  pool: pg.Pool,
  ctx: TenantContext,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if (!Uuid.safeParse(ctx.tenantId).success) {
    throw new Error("withTenant: tenantId must be a UUID");
  }
  if (ctx.userId !== undefined && !Uuid.safeParse(ctx.userId).success) {
    throw new Error("withTenant: userId must be a UUID");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [
      ctx.tenantId,
      ctx.userId ?? "",
    ]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
