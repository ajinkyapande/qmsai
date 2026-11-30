# `@qms/auth` API reference (Better Auth adapter)

Exported from `packages/adapters/auth/src/index.ts`. Implements ADR-0002; requirement IDs refer to
[docs/requirements/AUTH.md](../requirements/AUTH.md). A test fails if an export is missing from this page.

### `createAuthPool`
`createAuthPool(connectionString): pg.Pool` — pool for Better Auth with `search_path=auth`, using the same runtime role
(no RLS bypass). · AUTH-REQ-001

### `createAuth`
`createAuth({ authPool, secret, baseURL, plugins }): BetterAuth` — e-mail + password sign-in, identity stored in the
`auth` schema of our own Postgres, 12-hour sessions. Pass `[nextCookies()]` in Next.js, `[]` elsewhere.
· AUTH-REQ-001

### `passwordVerifier`
`passwordVerifier(authPool, email): CredentialVerifier` — implements the kernel port used by
[`signRecord`](kernel.md#signrecord): re-checks the password of the signed-in user at the moment of signing; unknown
users fail. Method reported: `"password"`. · AUTH-REQ-002

### `resolveAppUser`
`resolveAppUser(pool, tenantId, email): Promise<{ userId, displayName } | null>` — maps the session e-mail to the
tenant's **active** user (ignoring case); `null` means no tenant access. · AUTH-REQ-003
