import type pg from "pg";
import { appendAuditEvent } from "../audit/append";
import { publishEvent } from "../events/outbox";

function requireReason(reason: string): void {
  if (reason.trim() === "") throw new Error("A reason is required");
}

/** Creates a user in the current tenant (KER-REQ-100). E-mail is unique per tenant, ignoring case. */
export async function createUser(client: pg.ClientBase, input: { email: string; displayName: string }): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO kernel.app_user (tenant_id, email, display_name) VALUES (kernel.current_tenant_id(), $1, $2) RETURNING id`,
    [input.email, input.displayName],
  );
  const [{ id }] = rows as [{ id: string }];
  await appendAuditEvent(client, {
    action: "kernel.user.created",
    recordType: "kernel.user",
    recordId: id,
    after: { email: input.email, display_name: input.displayName, status: "active" },
  });
  return id;
}

/** Activates or disables a user, with a reason (KER-REQ-100). */
export async function setUserStatus(
  client: pg.ClientBase,
  input: { userId: string; status: "active" | "disabled"; reason: string },
): Promise<void> {
  requireReason(input.reason);
  const result = await client.query(`UPDATE kernel.app_user SET status = $2 WHERE id = $1`, [input.userId, input.status]);
  if (result.rowCount === 0) throw new Error(`unknown user ${input.userId}`);
  await appendAuditEvent(client, {
    action: "kernel.user.status_changed",
    recordType: "kernel.user",
    recordId: input.userId,
    after: { status: input.status },
    reason: input.reason,
  });
}

/**
 * Changes a user's display name (KER-REQ-103): the user themselves or a holder of kernel.user.admin. Signatures and
 * records keep the user id, so history stays attributable. Audited with before / after.
 */
export async function setDisplayName(client: pg.ClientBase, input: { userId: string; displayName: string }): Promise<void> {
  const me = ((await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`)).rows as [{ id: string | null }])[0].id;
  if (me === null) throw new Error("permission denied: no signed-in user");
  if (me !== input.userId && !(await hasPermission(client, me, "kernel.user.admin"))) throw new Error("permission denied: you can change only your own name");
  const name = input.displayName.trim();
  if (name === "") throw new Error("the name cannot be empty");
  const { rows } = await client.query<{ before: string }>(
    `UPDATE kernel.app_user u SET display_name = $2 FROM (SELECT display_name AS before FROM kernel.app_user WHERE id = $1) old WHERE u.id = $1 RETURNING old.before`,
    [input.userId, name],
  );
  const before = rows[0]?.before;
  if (before === undefined) throw new Error(`unknown user ${input.userId}`);
  await appendAuditEvent(client, { action: "kernel.user.renamed", recordType: "kernel.user", recordId: input.userId, before: { displayName: before }, after: { displayName: name } });
}

/** Creates or replaces a role and its permissions in the current tenant (KER-REQ-101). */
export async function defineRole(
  client: pg.ClientBase,
  input: { key: string; name: string; permissions: string[] },
): Promise<void> {
  await client.query(
    `INSERT INTO kernel.role (tenant_id, key, name) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name`,
    [input.key, input.name],
  );
  await client.query(`DELETE FROM kernel.role_permission WHERE role_key = $1`, [input.key]);
  await client.query(
    `INSERT INTO kernel.role_permission (tenant_id, role_key, permission)
     SELECT kernel.current_tenant_id(), $1, unnest($2::text[])`,
    [input.key, input.permissions],
  );
  await appendAuditEvent(client, {
    action: "kernel.role.defined",
    recordType: "kernel.role",
    recordId: input.key,
    after: { name: input.name, permissions: input.permissions },
  });
}

/** Assigns a role to a user, with a reason; audited and published (KER-REQ-102). */
export async function assignRole(
  client: pg.ClientBase,
  input: { userId: string; roleKey: string; reason: string },
): Promise<void> {
  requireReason(input.reason);
  const role = await client.query(`SELECT 1 FROM kernel.role WHERE key = $1`, [input.roleKey]);
  if (role.rowCount === 0) throw new Error(`unknown role "${input.roleKey}"`);
  await client.query(
    `INSERT INTO kernel.user_role (tenant_id, user_id, role_key) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT DO NOTHING`,
    [input.userId, input.roleKey],
  );
  await roleChanged(client, input, "assigned");
}

/** Removes a role from a user, with a reason; audited and published (KER-REQ-102). */
export async function removeRole(
  client: pg.ClientBase,
  input: { userId: string; roleKey: string; reason: string },
): Promise<void> {
  requireReason(input.reason);
  const result = await client.query(`DELETE FROM kernel.user_role WHERE user_id = $1 AND role_key = $2`, [
    input.userId,
    input.roleKey,
  ]);
  if (result.rowCount === 0) throw new Error(`role "${input.roleKey}" is not assigned to user ${input.userId}`);
  await roleChanged(client, input, "removed");
}

async function roleChanged(
  client: pg.ClientBase,
  input: { userId: string; roleKey: string; reason: string },
  change: "assigned" | "removed",
): Promise<void> {
  await appendAuditEvent(client, {
    action: `kernel.user.role_${change}`,
    recordType: "kernel.user",
    recordId: input.userId,
    after: { role: input.roleKey },
    reason: input.reason,
  });
  await publishEvent(client, {
    type: "kernel.user.role_changed",
    version: 1,
    payload: { userId: input.userId, roleKey: input.roleKey, change },
  });
}

/** True when an active user holds the permission through any assigned role (KER-REQ-101). */
export async function hasPermission(client: pg.ClientBase, userId: string, permission: string): Promise<boolean> {
  const { rows } = await client.query<{ granted: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM kernel.user_role ur
       JOIN kernel.app_user u ON u.tenant_id = ur.tenant_id AND u.id = ur.user_id
       JOIN kernel.role_permission rp ON rp.tenant_id = ur.tenant_id AND rp.role_key = ur.role_key
       WHERE ur.user_id = $1 AND u.status = 'active' AND rp.permission = $2
     ) AS granted`,
    [userId, permission],
  );
  return (rows as [{ granted: boolean }])[0].granted;
}

/** True when the user exists in the current tenant and is active. */
export async function isActiveUser(client: pg.ClientBase, userId: string): Promise<boolean> {
  const { rowCount } = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [userId]);
  return rowCount === 1;
}
