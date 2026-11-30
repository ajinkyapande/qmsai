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
