# Deployment — Vercel demo (prototype)

**Status:** demo deployment, 2026-11-30. Not validated, not for regulated use. Secrets are never written here.

| Item | Value |
|---|---|
| URL | https://qms-demo-seven.vercel.app (public; sign-in required; sign-up closed) |
| Vercel project | `qms-demo` in team `qmsai`; root directory `apps/web`; Next.js; Node 24.x; files outside root included |
| Functions region | `bom1` (Mumbai), set via API `resourceConfig.functionDefaultRegions` (Fluid compute ignores `vercel.json` regions) |
| Database | Supabase `qms-demo-db` via Vercel Marketplace, `aws-0-ap-south-1` (Mumbai), PostgreSQL 17 |
| Build | pnpm 12.23.0 via corepack (`ENABLE_EXPERIMENTAL_COREPACK=1`), lockfile committed |
| Upload filter | `.vercelignore` excludes `docs/source`, `docs/analysis`, env/credential files |

## Runtime roles (no RLS bypass)
- `qms_app_demo` — app connections (member of `qms_app_role`), through the transaction pooler (port 6543) as `qms_app_demo.<project-ref>`.
- `qms_auth_demo` — Better Auth connections; role setting `search_path = qms_auth` (poolers ignore connection options).
- Migrations and seeding use the Supabase `postgres` admin user through the session pooler (port 5432); it is not a superuser,
  which migration 0001 accounts for.

## Environment variables (production, all secret)
`DATABASE_URL`, `AUTH_DATABASE_URL`, `QMS_TENANT_ID`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ENABLE_EXPERIMENTAL_COREPACK`,
`CRON_SECRET` (Vercel sends it to `/api/cron/daily`, daily 00:30 UTC; without it the route refuses every call),
`RESEND_API_KEY` (injected by the Resend Marketplace integration) and `EMAIL_FROM` (e.g. `QMS <noreply@your-domain>`).
Without `RESEND_API_KEY` mails are only printed in the function log.
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (injected by the Supabase integration) select Supabase Storage for files
(private bucket `qms-files`, created by `upgrade-remote.ts`); without them, files go to `apps/web/.files.local/`.

## E-mail (Resend)
- Installed through the Vercel Marketplace (Resend integration), which injects `RESEND_API_KEY`.
- Until a domain is verified, `EMAIL_FROM=QMS <onboarding@resend.dev>` delivers **only to the Resend account owner's
  address**; other recipients fail with 403 (visible as failed deliveries in `kernel.notification`, and as an error
  when inviting). A `*.vercel.app` address can never send mail.
- To mail everyone: buy or attach a domain in Vercel (Domains → Buy), add it in Resend (Domains → Add → Auto
  Configure, which writes the DNS records into Vercel), wait for "Verified", set `EMAIL_FROM=QMS <noreply@<domain>>`
  and redeploy.
The Supabase integration also injects `POSTGRES_*` / `SUPABASE_*` variables; the app does not use them at runtime.

## Steps (repeatable)
1. `vercel env pull apps/web/.env.supabase.local --environment production` (git-ignored).
2. Seed an **empty** database: `SEED_TARGET_URL=$POSTGRES_URL_NON_POOLING SEED_POOLER_URL=$POSTGRES_URL SEED_APP_URL=<url> npx tsx apps/web/scripts/seed.ts`
   → writes `apps/web/.env.deploy.local` and `apps/web/.demo-credentials.local` (both git-ignored, mode 600).
3. Copy the five variables from `.env.deploy.local` to Vercel (`vercel env add <NAME> production`).
4. `vercel deploy --prod` from the repository root.
5. `BASE_URL=<url> pnpm --filter @qms/web smoke` (26 end-to-end checks; leaves one example SOP).

## Upgrading the live demo (keeps users and passwords)
`SEED_TARGET_URL=$POSTGRES_URL_NON_POOLING npx tsx apps/web/scripts/upgrade-remote.ts` applies pending migrations and
adds what newer releases need (PDF layout, private storage bucket and stored PDFs of approved revisions; periodic
reviewer role/user and review settings; training: trainer/training-admin/staff
roles, trainer user, demo training rules and matrix, delivery of past DOC events). Safe to run again.
New logins are appended to `apps/web/.demo-credentials.vercel.local`. Then `vercel deploy --prod`.
Note: review reminders exist only for revisions that became effective after the upgrade.

## Known limitations (fix before any real use)
- TLS to Supabase is encrypted but the certificate is not verified (libpq `require`): install the Supabase CA and use `verify-full`.
- Single demo tenant; no user administration, password reset or MFA screens; prototype UI outside the coverage gate.
- Demo data only. ADR-0007 (database host) and ADR-0010 (residency) remain open decisions; this demo uses Supabase in Mumbai.

## Onboarding real users with a free e-mail service
Invitations, password resets and notifications are sent by Resend (EMAIL-REQ-001). The free plan is enough to start:
about **3,000 e-mails a month and 100 a day** (check resend.com/pricing for the current limits), which covers a few
hundred users. The one real requirement is **a domain you own**, because Resend only delivers to anyone once the
sender's domain is verified.
1. Buy a domain (a `.com` or `.in` costs roughly ₹800 to ₹1,200 a year), for example `yourproduct.in`.
2. In Vercel: Domains, add it to the project (or buy it there). Optionally serve the app at `app.yourproduct.in`.
3. In Resend: Domains, Add Domain, choose "Auto configure" (it writes the DNS records into Vercel DNS) or copy the SPF, DKIM
   and DMARC records into your DNS provider. Wait for the status "Verified".
4. In Vercel project settings set `EMAIL_FROM` to `QMS <noreply@yourproduct.in>` (the Resend key is already injected by the
   integration), then redeploy (`pnpm ship:live`).
5. Sign in as the administrator, open Users, invite one real address first (your own, on a different mailbox), and check it arrives,
   not in spam, and that the link lets you choose a password.
6. Invite the other users. Each gets a link valid for 72 hours; "Send invitation again" makes a new one.
Until a domain is verified, Resend delivers only to the account owner's address, and a `*.vercel.app` address can never send.
**No e-mail at all?** Without `RESEND_API_KEY` the app prints mails to the server log, so an administrator can read an
invitation link there and send it to the user by another channel; this is for emergencies, not routine use.
Alternatives, if Resend does not suit: Brevo's free plan (about 300 e-mails a day) or Amazon SES (about US$0.10 per thousand
e-mails). Both need a small code change, because the app has only the Resend sender today; the sender is a single, replaceable piece.
Using Gmail or a personal mailbox is not recommended: daily limits are low, messages often go to spam, and it breaks the rule
that a system sender should not be a person's account.
