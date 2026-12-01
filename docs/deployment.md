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
