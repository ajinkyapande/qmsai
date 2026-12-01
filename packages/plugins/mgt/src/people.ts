import type pg from "pg";

/** Active users who may assess for a function: they hold its role and mgt.change.assess. */
export async function assessorsOf(client: pg.ClientBase, functionKeys: string[]): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT DISTINCT u.id FROM kernel.app_user u
       JOIN kernel.user_role ur ON ur.user_id = u.id
       JOIN mgt.function f ON f.role_key = ur.role_key AND f.key = ANY($1)
      WHERE u.status = 'active' AND EXISTS (
        SELECT 1 FROM kernel.user_role r2 JOIN kernel.role_permission rp ON rp.role_key = r2.role_key
         WHERE r2.user_id = u.id AND rp.permission = 'mgt.change.assess')`,
    [functionKeys],
  );
  return rows.map((r) => r.id);
}

/** Active users holding a permission. */
export async function holdersOf(client: pg.ClientBase, permission: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT DISTINCT u.id FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id
       JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = $1
      WHERE u.status = 'active'`,
    [permission],
  );
  return rows.map((r) => r.id);
}

/** The signed-in user, or an error when there is none. */
export async function signedInUser(client: pg.ClientBase): Promise<string> {
  const me = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const userId = (me.rows as [{ id: string | null }])[0].id;
  if (userId === null) throw new Error("permission denied: no signed-in user");
  return userId;
}
