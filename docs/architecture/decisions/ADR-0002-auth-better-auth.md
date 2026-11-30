# ADR-0002 — Authentication: Better Auth; e-signature as a kernel service

**Status:** Accepted (2026-11-30)

## Decision
Use **Better Auth** (open-source TypeScript library), storing users, sessions and credentials in **our own Postgres**, with its Drizzle adapter, TOTP MFA and organisation support (organisation = tenant membership). **Electronic signatures are implemented in the kernel**: they re-check the user's credentials (password + MFA where required) at the moment of signing, and they write a signature record bound to the record version hash (ARCHITECTURE §7.2).

## Why
- No identity data in a third-party SaaS. This keeps the residency options open (ADR-0010) and avoids an extra supplier to qualify.
- Organisation/membership features fit multi-tenancy; SSO (SAML/OIDC) can be added per tenant later.
- E-signature semantics (meaning, reason, binding to record content, audit) are a regulatory concern and must not depend on library behaviour.

## Alternatives considered
- **Auth.js:** less built-in organisation/MFA support.
- **Clerk / WorkOS / Auth0:** strong features, but identity is stored with a third party (residency, supplier control) and recurring cost per user.

## Consequences
- We own password policy, lockout and MFA enrolment flows (library helpers available).
- Re-verify at implementation: org plugin schema and session "freshness" behaviour in the pinned version. Search results showed schema changes across 1.x versions.
