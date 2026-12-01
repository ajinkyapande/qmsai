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

export interface DocScope {
  typeCode: string;
  department: string | null;
}

export async function signedInUser(client: pg.ClientBase, permission: string): Promise<string> {
  const { rows } = await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`);
  const userId = (rows as [{ id: string | null }])[0].id;
  if (userId === null) throw new Error(`permission denied: ${permission} (no signed-in user)`);
  return userId;
}

/** Whether a user may use a DOC permission on a document of this type and department (DOC-REQ-092). */
export async function userMay(client: pg.ClientBase, userId: string, permission: string, scope: DocScope): Promise<boolean> {
  const { rows } = await client.query<{ ok: boolean }>(`SELECT doc.user_may($1, $2, $3, $4) AS ok`, [userId, permission, scope.typeCode, scope.department]);
  return (rows as [{ ok: boolean }])[0].ok;
}

const where = (scope: DocScope) => (scope.department === null ? scope.typeCode : `${scope.typeCode} / ${scope.department}`);

/** The signed-in user, or a refusal when they lack the permission for this document type and department. */
export async function requireDocPermission(client: pg.ClientBase, permission: string, scope: DocScope): Promise<string> {
  const userId = await signedInUser(client, permission);
  if (!(await userMay(client, userId, permission, scope))) throw new Error(`permission denied: ${permission} (not for ${where(scope)})`);
  return userId;
}

