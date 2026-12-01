import { hasPermission } from "@qms/kernel";
import type pg from "pg";

/** Returns the signed-in user, or throws when there is none or the user lacks the permission. */
export async function requirePermission(client: pg.ClientBase, permission: string): Promise<string> {
  const { rows } = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const userId = (rows as [{ id: string | null }])[0].id;
  if (userId === null) throw new Error(`permission denied: ${permission} (no signed-in user)`);
  if (!(await hasPermission(client, userId, permission))) throw new Error(`permission denied: ${permission}`);
  return userId;
}

