# EMAIL — E-mail adapter: Requirements

**Adapter:** `@qms/email` (implements the kernel `Notifier` port) · **Status:** Draft, 2026-12-01.
**Sources:** ARCHITECTURE §10 (e-mail behind a port; title + link only), KER-REQ-176; ADR-0004 (no long-running
workers: mails are sent by idempotent jobs/actions with retries). Provider chosen by the user: Resend.

| ID | Requirement | Source |
|---|---|---|
| EMAIL-REQ-001 | Mails are sent through the Resend HTTP API with the tenant/deployment's API key and sender address. A refused or failed send raises an error with the provider's status and message, so the kernel records the failed delivery and retries | ARCHITECTURE §10; KER-REQ-176 |
| EMAIL-REQ-002 | A notification mail contains only the notification title and an absolute link into the application (no record content); links must point inside the application; text is HTML-escaped | KER-REQ-176; ARCHITECTURE §11 |
| EMAIL-REQ-003 | Without a configured provider (local development) mails are printed instead of sent | CLAUDE.md (local demo) |

Operational note: the sender domain must be verified in Resend (SPF/DKIM DNS records). Until then Resend's test sender
only delivers to the Resend account owner's own address; other recipients fail with 403 and stay visible as failed
deliveries.
