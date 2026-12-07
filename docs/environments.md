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

## One-off setup of staging (done 2026-12-07, free plans only)
Staging: https://qms-staging-three.vercel.app (Vercel Hobby project `qms-staging`, Supabase Free project `qms-staging-db`, Mumbai).
1. `vercel project create qms-staging`; set framework `nextjs`, root directory `apps/web`, Node 24.x (without these every page is a 404).
2. `vercel integration add supabase --name qms-staging-db --no-connect`, then connect it to the staging project from a scratch
   directory linked to it, and `vercel env pull` into `apps/web/.env.staging.local`; add `APP_URL`, `VERCEL_PROJECT_ID`, `VERCEL_ORG_ID`.
   Use the address Vercel actually assigned (`vercel inspect <deployment>`), never a guessed one: guessed names can belong to strangers.
3. Seed the empty database with `SEED_ENV_OUT=../.env.staging-deploy.local SEED_CREDENTIALS_OUT=../.demo-credentials.staging.local`
   (see docs/deployment.md), then copy the five variables to the staging project (production and preview).
4. Create the `staging` branch from `main`. `pnpm ship:staging`.

Free-plan limits to know: Supabase Free pauses a project after a week without activity and has no backups; Vercel Hobby is for
non-commercial use. Fine for a pilot, to be replaced before real customer data (see docs/plans/PRODUCTION_AND_COMMERCIAL_PLAN.md).
Branch protection on private repositories needs a paid GitHub plan; until then the rule is by convention.
