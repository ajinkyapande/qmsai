# AUTH — Authentication adapter (Better Auth) Requirements

**Status:** Draft, 2026-11-30. Implements ADR-0002. Package: `packages/adapters/auth`.
Tests reference these IDs as `@req("AUTH-REQ-NNN")`.

| ID | Requirement | ISO / source |
|---|---|---|
| AUTH-REQ-001 | Users sign up and sign in with e-mail and password through Better Auth. Identity data (users, sessions, password hashes) is stored in our own PostgreSQL, in the `qms_auth` schema; wrong passwords are refused | ADR-0002; 4.2.5 (security) |
| AUTH-REQ-002 | The kernel's `CredentialVerifier` port is implemented by re-checking the signed-in user's password against the stored hash at the moment of signing; unknown users fail | KER-REQ-140; ARCHITECTURE §7.2 |
| AUTH-REQ-004 | Public sign-up can be switched off; the deployed app runs with sign-up closed, so only provisioned users can sign in | 5.5.1; ARCHITECTURE §11 |
| AUTH-REQ-005 | The adapter also works behind transaction-mode connection poolers, where the `qms_auth` schema is set on the database login role instead of per connection | ARCHITECTURE §5.1 (poolers) |
| AUTH-REQ-003 | A signed-in identity is mapped to the tenant's user by e-mail (ignoring case). Unknown or disabled users get no tenant access | 5.5.1; KER-REQ-100, 101 |
| AUTH-REQ-006 | An administrator (permission `kernel.user.admin`) invites an employee by e-mail with name and roles: the tenant user and roles are created (audited) and the employee receives a link, valid 72 hours and usable once, to choose their own password; invitations can be re-sent | 5.5.1, 6.2; user request 2026-12-01 |
| AUTH-REQ-007 | Users who forgot their password request a reset link by e-mail (valid 1 hour, usable once); the answer never reveals whether an address exists; passwords have at least 12 characters | ARCHITECTURE §11 |
| AUTH-REQ-008 | The administrator sees all users with their roles and status and changes roles with a reason (audited); unknown roles are refused and an administrator cannot remove their own administrator rights | 5.5.1; 4.2.5 |
| AUTH-REQ-009 | The administrator disables a user (e.g. who left) so they lose access, and can re-enable them; administrators cannot disable themselves | 5.5.1; ARCHITECTURE §11 |
