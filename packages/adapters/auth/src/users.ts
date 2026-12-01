import { randomBytes } from "node:crypto";
import { assignRole, createUser, hasPermission, removeRole, setUserStatus, withTenant } from "@qms/kernel";
import type pg from "pg";
import { createAuth, MIN_PASSWORD_LENGTH } from "./auth";

/** Permission that allows inviting users and changing their roles and status. */
export const USER_ADMIN_PERMISSION = "kernel.user.admin";

/** A mail the user administration needs sent (invitation or password reset); the app chooses the wording/channel. */
export interface UserMail {
  to: string;
  kind: "invitation" | "password_reset";
  name: string;
  /** Link that lets the person choose a password (valid 72 h for invitations, 1 h for resets). */
  url: string;
  /** Display name of the inviting administrator (invitations only). */
  invitedBy?: string;
}

export interface UserAdminDeps {
  appPool: pg.Pool;
  tenantId: string;
  authPool: pg.Pool;
  secret: string;
  /** Public base URL of the app; password links point to `${baseURL}/reset-password`. */
  baseURL: string;
  sendMail: (mail: UserMail) => Promise<void>;
}

export interface ListedUser {
  userId: string;
  email: string;
  displayName: string;
  status: "active" | "disabled";
  roleKeys: string[];
  createdAt: Date;
}

const INVITE_VALID_SECONDS = 72 * 60 * 60;

/**
 * User administration for one tenant (AUTH-REQ-006..009): invitations by e-mail, password resets, roles and status.
 * Tenant users and roles live in the kernel (audited there); logins live in Better Auth.
 */
export function createUserAdmin(deps: UserAdminDeps) {
  // Who is being mailed, so one Better Auth callback can word invitations and resets differently.
  const pending = new Map<string, Omit<UserMail, "to" | "url">>();
  const mailer = (defaultKind: UserMail["kind"], expiresIn?: number) =>
    createAuth({
      authPool: deps.authPool,
      secret: deps.secret,
      baseURL: deps.baseURL,
      plugins: [],
      allowSignUp: true, // only used server-side, for invited users
      ...(expiresIn ? { resetPasswordTokenExpiresIn: expiresIn } : {}),
      sendResetPassword: async ({ user, url }) => {
        const key = user.email.toLowerCase();
        const extra = pending.get(key) ?? { kind: defaultKind, name: user.name };
        pending.delete(key);
        await deps.sendMail({ to: key, url, ...extra });
      },
    });
  const inviteAuth = mailer("invitation", INVITE_VALID_SECONDS);
  const resetAuth = mailer("password_reset");
  const redirectTo = new URL("/reset-password", deps.baseURL).toString();

  const asAdmin = async <T,>(adminUserId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> =>
    withTenant(deps.appPool, { tenantId: deps.tenantId, userId: adminUserId }, async (c) => {
      if (!(await hasPermission(c, adminUserId, USER_ADMIN_PERMISSION))) throw new Error(`permission denied: ${USER_ADMIN_PERMISSION}`);
      return fn(c);
    });

  async function requireRoles(c: pg.ClientBase, roleKeys: string[]): Promise<void> {
    const { rows } = await c.query<{ key: string }>(`SELECT key FROM kernel.role WHERE key = ANY($1)`, [roleKeys]);
    const known = new Set(rows.map((r) => r.key));
    const unknown = roleKeys.find((k) => !known.has(k));
    if (unknown !== undefined) throw new Error(`unknown role: ${unknown}`);
  }

  /** Sends an invitation link to an existing tenant user, creating their login if needed. */
  async function sendInvitation(email: string, name: string, invitedBy: string): Promise<void> {
    const existing = await deps.authPool.query(`SELECT 1 FROM qms_auth."user" WHERE lower(email) = lower($1)`, [email]);
    if (existing.rows.length === 0) {
      // Unusable random password: the invitee sets their own through the link.
      await inviteAuth.api.signUpEmail({ body: { email, name, password: randomBytes(32).toString("base64url") } });
    }
    pending.set(email.toLowerCase(), { kind: "invitation", name, invitedBy });
    await inviteAuth.api.requestPasswordReset({ body: { email, redirectTo } });
  }

  async function adminName(c: pg.ClientBase, adminUserId: string): Promise<string> {
    const { rows } = await c.query<{ display_name: string }>(`SELECT display_name FROM kernel.app_user WHERE id = $1`, [adminUserId]);
    return (rows as [{ display_name: string }])[0].display_name;
  }

  return {
    /** Creates a tenant user with roles and e-mails an invitation to set a password (AUTH-REQ-006). */
    async inviteUser(adminUserId: string, input: { email: string; name: string; roleKeys: string[] }): Promise<string> {
      const email = input.email.trim().toLowerCase();
      const name = input.name.trim();
      if (name === "") throw new Error("a name is required");
      const { userId, invitedBy } = await asAdmin(adminUserId, async (c) => {
        const dup = await c.query(`SELECT 1 FROM kernel.app_user WHERE lower(email) = $1`, [email]);
        if (dup.rows.length > 0) throw new Error(`a user with e-mail ${email} already exists`);
        await requireRoles(c, input.roleKeys);
        const id = await createUser(c, { email, displayName: name });
        for (const roleKey of input.roleKeys) await assignRole(c, { userId: id, roleKey, reason: "Invited by administrator" });
        return { userId: id, invitedBy: await adminName(c, adminUserId) };
      });
      await sendInvitation(email, name, invitedBy);
      return userId;
    },

    /** Sends the invitation again, e.g. after the link expired (AUTH-REQ-006). */
    async resendInvitation(adminUserId: string, userId: string): Promise<void> {
      const { email, name, invitedBy } = await asAdmin(adminUserId, async (c) => {
        const { rows } = await c.query<{ email: string; display_name: string }>(`SELECT email, display_name FROM kernel.app_user WHERE id = $1`, [userId]);
        const u = rows[0];
        if (u === undefined) throw new Error("user not found");
        return { email: u.email, name: u.display_name, invitedBy: await adminName(c, adminUserId) };
      });
      await sendInvitation(email, name, invitedBy);
    },

    /** "Forgot password": mails a reset link if the address has a login; says nothing either way (AUTH-REQ-007). */
    async requestPasswordReset(email: string): Promise<void> {
      await resetAuth.api.requestPasswordReset({ body: { email: email.trim().toLowerCase(), redirectTo } });
    },

    /** Sets a new password with a link's token (invitation or reset). Tokens work once (AUTH-REQ-006, 007). */
    async resetPassword(token: string, newPassword: string): Promise<void> {
      if (newPassword.length < MIN_PASSWORD_LENGTH) throw new Error(`the password must have at least ${MIN_PASSWORD_LENGTH} characters`);
      try {
        await resetAuth.api.resetPassword({ body: { token, newPassword } });
      } catch {
        throw new Error("this link is invalid or expired; ask for a new one");
      }
    },

    /** Users of the tenant with their roles (AUTH-REQ-008). */
    async listUsers(adminUserId: string): Promise<ListedUser[]> {
      return asAdmin(adminUserId, async (c) => {
        const { rows } = await c.query<ListedUser>(
          `SELECT u.id AS "userId", u.email, u.display_name AS "displayName", u.status, u.created_at AS "createdAt",
                  coalesce(array_agg(r.role_key ORDER BY r.role_key) FILTER (WHERE r.role_key IS NOT NULL), '{}') AS "roleKeys"
             FROM kernel.app_user u LEFT JOIN kernel.user_role r ON r.user_id = u.id
            GROUP BY u.id ORDER BY u.display_name`,
        );
        return rows;
      });
    },

    /** Replaces a user's roles; every change is audited with the reason (AUTH-REQ-008). */
    async setUserRoles(adminUserId: string, input: { userId: string; roleKeys: string[]; reason: string }): Promise<void> {
      const reason = input.reason.trim();
      if (reason === "") throw new Error("a reason is required");
      await asAdmin(adminUserId, async (c) => {
        await requireRoles(c, input.roleKeys);
        const current = (await c.query<{ role_key: string }>(`SELECT role_key FROM kernel.user_role WHERE user_id = $1`, [input.userId])).rows.map((r) => r.role_key);
        for (const roleKey of input.roleKeys.filter((k) => !current.includes(k))) await assignRole(c, { userId: input.userId, roleKey, reason });
        for (const roleKey of current.filter((k) => !input.roleKeys.includes(k))) await removeRole(c, { userId: input.userId, roleKey, reason });
        if (input.userId === adminUserId && !(await hasPermission(c, adminUserId, USER_ADMIN_PERMISSION))) {
          throw new Error("you cannot remove your own administrator rights; ask another administrator");
        }
      });
    },

    /** Disables or re-enables a user; disabled users cannot sign in to the tenant (AUTH-REQ-009). */
    async setUserActive(adminUserId: string, input: { userId: string; active: boolean; reason: string }): Promise<void> {
      if (input.userId === adminUserId && !input.active) throw new Error("you cannot disable yourself");
      await asAdmin(adminUserId, (c) => setUserStatus(c, { userId: input.userId, status: input.active ? "active" : "disabled", reason: input.reason }));
    },
  };
}

export type UserAdmin = ReturnType<typeof createUserAdmin>;
