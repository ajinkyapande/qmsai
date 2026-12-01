import type pg from "pg";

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
