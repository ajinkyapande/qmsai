# AUTH — Authentication adapter (Better Auth) Requirements

**Status:** Draft, 2026-11-30. Implements ADR-0002. Package: `packages/adapters/auth`.
Tests reference these IDs as `@req("AUTH-REQ-NNN")`.

| ID | Requirement | ISO / source |
|---|---|---|
| AUTH-REQ-001 | Users sign up and sign in with e-mail and password through Better Auth. Identity data (users, sessions, password hashes) is stored in our own PostgreSQL, in the `auth` schema; wrong passwords are refused | ADR-0002; 4.2.5 (security) |
| AUTH-REQ-002 | The kernel's `CredentialVerifier` port is implemented by re-checking the signed-in user's password against the stored hash at the moment of signing; unknown users fail | KER-REQ-140; ARCHITECTURE §7.2 |
| AUTH-REQ-003 | A signed-in identity is mapped to the tenant's user by e-mail (ignoring case). Unknown or disabled users get no tenant access | 5.5.1; KER-REQ-100, 101 |
