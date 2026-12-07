# Environments: staging and production

Changes reach users in two steps. Nothing goes to production that has not first run on staging.

| | Staging | Production |
|---|---|---|
| Purpose | try every change with demo data; run the full smoke test | the company's real use |
| Git branch | `staging` | `main` |
| Vercel project | its own (`qms-staging`) | `qms-demo` |
| Database | its own Postgres + file bucket (never shared) | its own |
| Data | demo and scenario data, can be reset | real data, never reset by a tool without written approval |
| Checks after deploy | full smoke test (creates and changes data) | read-only environment check |

## The flow
1. Work on a feature branch; open a PR into `staging`. CI runs `pnpm verify`.
2. After merge: `pnpm ship:staging` (migrates the staging database, deploys, runs the full smoke test).
3. Look at it on staging. When satisfied, open a PR `staging` -> `main` (a promotion; one PR per release).
4. After merge: `pnpm ship:production` (refuses unless the commit is already on `staging`; migrates, deploys,
   runs the read-only check). `pnpm ship:live` is the same as `ship:production`.

Migrations run on staging first, so a faulty migration is found there. Migrations must stay backward compatible with the
previous release (add, do not drop or rename in one step) so a rollback of the code is possible.

## Files (all git-ignored, per developer)
- Staging: `apps/web/.env.staging.local` (database + bucket credentials, `APP_URL`, `VERCEL_PROJECT_ID`, `VERCEL_ORG_ID`),
  `.env.staging-deploy.local`, `.demo-credentials.staging.local`.
- Production: `.env.supabase.local`, `.env.deploy.local`, `.demo-credentials.vercel.local` (as before).

## One-off setup of staging
1. Create a second Vercel project `qms-staging` and a second database (Supabase integration, Mumbai region).
2. Put its variables in `apps/web/.env.staging.local`.
3. Create the `staging` branch from `main` and protect it like `main`.
4. `pnpm ship:staging`, then seed demo data with `SEED_TARGET_URL=<staging url> pnpm --filter @qms/web seed:remote`.
