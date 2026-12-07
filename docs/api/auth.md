# `@qms/auth` API reference (Better Auth adapter)

Exported from `packages/adapters/auth/src/index.ts`. Implements ADR-0002; requirement IDs refer to
[docs/requirements/AUTH.md](../requirements/AUTH.md). A test fails if an export is missing from this page.

### `createAuthPool`
`createAuthPool(connectionString, searchPath = "connection"): pg.Pool` — pool for Better Auth's `qms_auth` schema.
`"connection"` sets `search_path=qms_auth` per connection (local, direct connections); `"role"` relies on the login role's
own `search_path` (required behind transaction poolers such as Supabase's). · AUTH-REQ-001, 005

### `createAuth`
`createAuth({ authPool, secret, baseURL, plugins, allowSignUp }): BetterAuth` — e-mail + password sign-in, identity
stored in the `qms_auth` schema of our own Postgres, 12-hour sessions. Pass `[nextCookies()]` in Next.js, `[]` elsewhere.
`allowSignUp: false` in deployed apps (only provisioned users). · AUTH-REQ-001, 004

### `passwordVerifier`
`passwordVerifier(authPool, email): CredentialVerifier` — implements the kernel port used by
[`signRecord`](kernel.md#signrecord): re-checks the password of the signed-in user at the moment of signing; unknown
users fail. Method reported: `"password"`. · AUTH-REQ-002

### `resolveAppUser`
`resolveAppUser(pool, tenantId, email): Promise<{ userId, displayName } | null>` — maps the session e-mail to the
tenant's **active** user (ignoring case); `null` means no tenant access. · AUTH-REQ-003

## User administration (invitations, passwords, roles)

### `USER_ADMIN_PERMISSION`
`"kernel.user.admin"` — the permission that allows inviting users and changing their roles and status.

### `generateTemporaryPassword`
`generateTemporaryPassword(): string` — a readable random password of three groups of five characters (for example `Hq7nK-m3Wvd-Xs9bT`) without look-alike characters. · AUTH-REQ-010

### `MIN_PASSWORD_LENGTH`
`12` — minimum password length for every password set through Better Auth (sign-up, invitation, reset). · AUTH-REQ-007

### `createUserAdmin`
`createUserAdmin({ appPool, tenantId, authPool, secret, baseURL, sendMail }): UserAdmin` — user administration of one
tenant. `sendMail(mail: UserMail)` receives `{ to, kind: "invitation" | "password_reset", name, url, invitedBy? }`; the
app words and sends it (e.g. through `@qms/email`). Methods:

| Method | Needs `kernel.user.admin` | What it does |
|---|---|---|
| `inviteUser(adminUserId, { email, name, roleKeys[] }): userId` | yes | Creates the tenant user and roles (audited), a login with an unusable random password, and mails an invitation link (valid 72 h) to choose a password. Refuses existing e-mails, unknown roles, empty names. · AUTH-REQ-006 |
| `resendInvitation(adminUserId, userId)` | yes | Mails a new invitation link. · AUTH-REQ-006 |
| `createWithTemporaryPassword(adminUserId, { email, name, roleKeys[], temporaryPassword? }): { userId, temporaryPassword }` | yes | Creates the tenant user and roles (audited) and a login with a temporary password: the one typed (at least 12 characters) or a generated one, returned once to share. No e-mail. The user must choose their own password at first sign-in. Refuses existing e-mails, unknown roles, empty names, short passwords. · AUTH-REQ-010, 011 |
| `issueTemporaryPassword(adminUserId, userId, temporaryPassword?): { temporaryPassword }` | yes | New temporary password for an existing user: the old one stops working, sessions end, the first-sign-in change is required again. Audited. · AUTH-REQ-012 |
| `mustChangePassword(email): boolean` | no | Whether the user still has to choose their own password. · AUTH-REQ-011 |
| `clearMustChangePassword(email)` | no | Lifts the requirement after the user has set their own password. · AUTH-REQ-011 |
| `requestPasswordReset(email)` | no | "Forgot password": mails a reset link (valid 1 h) if the address has a login; never says whether it exists. · AUTH-REQ-007 |
| `resetPassword(token, newPassword)` | no | Sets the password with a link's token (works once; at least 12 characters). · AUTH-REQ-006, 007 |
| `listUsers(adminUserId): ListedUser[]` | yes | Users with e-mail, name, status, roles, created, and whether they still must choose their own password. · AUTH-REQ-008, 013 |
| `setUserRoles(adminUserId, { userId, roleKeys[], reason })` | yes | Adds/removes roles with the reason (audited). Refuses unknown roles and removing your own admin rights. · AUTH-REQ-008 |
| `deleteUser(adminUserId, { userId, reason })` | yes | Deletes a user who never did anything, with their sign-in record (KER-REQ-104). Refuses users with history (disable them instead) and yourself. Audited. · AUTH-REQ-014 |
| `setUserActive(adminUserId, { userId, active, reason })` | yes | Disables (no tenant access) or re-enables a user; never yourself. · AUTH-REQ-009 |

The links point to Better Auth's `/api/auth/reset-password/<token>?callbackURL=<baseURL>/reset-password`, which
checks the token and opens the app's `/reset-password?token=…` page.

