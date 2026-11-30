import { withTenant } from "@qms/kernel";
import type pg from "pg";

/** Maps a signed-in e-mail to the tenant's active user (AUTH-REQ-003); null when there is none. */
export async function resolveAppUser(
  pool: pg.Pool,
  tenantId: string,
  email: string,
): Promise<{ userId: string; displayName: string } | null> {
  const { rows } = await withTenant(pool, { tenantId }, (c) =>
    c.query<{ id: string; display_name: string }>(
      `SELECT id, display_name FROM kernel.app_user WHERE lower(email) = lower($1) AND status = 'active'`,
      [email],
    ),
  );
  const row = rows[0];
  return row === undefined ? null : { userId: row.id, displayName: row.display_name };
}
