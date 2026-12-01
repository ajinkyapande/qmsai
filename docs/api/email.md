# `@qms/email` API reference (e-mail adapter)

Exported from `packages/adapters/email/src/index.ts`. Requirement IDs refer to
[docs/requirements/EMAIL.md](../requirements/EMAIL.md). A test fails if an export is missing from this page.

### `resendSender`
`resendSender({ apiKey, from, fetch? }): SendEmail` — sends one `EmailMessage` (`{ to, subject, text, html }`) through
`POST https://api.resend.com/emails`. Throws `Resend <status>: <message>` on any non-2xx answer. · EMAIL-REQ-001

### `consoleSender`
`consoleSender(log = console.log): SendEmail` — prints the mail instead of sending it (local development). · EMAIL-REQ-003

### `composeEmail`
`composeEmail(to, subject, intro, actionLabel, url): EmailMessage` — the plain text + HTML layout used for all mails:
one sentence, one button, the link again in the footer. All text is HTML-escaped. · EMAIL-REQ-002

### `notifierFor`
`notifierFor(send: SendEmail, appUrl): Notifier` — the kernel [`Notifier`](kernel.md#delivernotifications) port:
subject and sentence = notification title, button "Open in QMS" with the absolute link. Refuses links that are not paths
inside the app. Use with [`deliverNotifications`](kernel.md#delivernotifications). · EMAIL-REQ-002
