---
name: qms-batch
description: Checklist for implementing one QMS feature batch (requirements → tests → code → docs → verify → commit → PR → deploy) with the project's compact scripts. Use when starting or finishing any implementation batch in this repository.
---

# QMS feature batch

Follow CLAUDE.md. This is the order of work and the commands that keep output small.

## 1. Requirements first
- Add/adjust rows in `docs/requirements/<MODULE>.md` (`| ID | Requirement | ISO / source | … | Priority |`).
- Never invent regulatory values: a value the sources do not give is a tenant setting **without default**; note the
  open question (Q-nnn) instead of asking mid-batch.

## 2. Branches (one package per branch, PR base always `main`)
- `kernel/<topic>` → `plugin/<module>-<n>` → `app/<topic>`; later branches build on earlier ones; each PR says so.
- Plugins never import plugins; the app composes; kernel changes only on a kernel branch.

## 3. Test first, then code
- New test file in the package's `test/`, every `describe` tagged `@req("ID")`.
- Reuse helpers: `test/helpers.ts` (`setupTenant`, `verifier`, `signature`, `dbDate`), memory `FileStore` pattern.
- Run one package fast: `cd <pkg> && npx vitest run test/<file>.test.ts`.
- Coverage gaps: `pnpm uncovered <package dir>` (prints file:line + source). v8 sometimes mis-records an `if`;
  rewrite it as an expression rather than adding ignore comments.

## 4. Docs in the same commit
- `docs/api/<package>.md`: a `### \`export\`` section for every new export (a test enforces it).
- Requirement status line in `docs/requirements/<MODULE>.md`; `CHANGELOG.md` entry.
- `pnpm rtm` regenerates `docs/validation/RTM.md` (never edit it by hand).

## 5. Verify and commit
- `pnpm verify` → must print `VERIFY OK` (typecheck, lint, tests, 100% coverage, RTM up to date).
- Commit with `QMS_SKIP_GUIDE=1 git commit` while the user guide is parked. Message per cbea.ms (the commit-msg
  hook checks the subject); end with the Co-Authored-By trailer. The pre-commit hook refuses confidential files.
- `git push -u origin <branch>` and `gh pr create --base main` (body = commit body + what it builds on).

## 6. App and deploy (app branch)
- Server actions in `apps/web/app/actions.ts` (redirect with `?ok=`/`?error=`), pages under `app/(shell)/…`,
  seed in `apps/web/scripts/seed.ts`, live upgrade in `apps/web/scripts/upgrade-remote.ts` (idempotent),
  smoke checks in `apps/web/scripts/smoke.ts` (strip `<!-- -->` before matching rendered text).
- `pnpm local:reset` → reseed, restart dev, smoke (one line per step).
- `pnpm ship:live` → live DB upgrade, Vercel deploy, live smoke.

## 7. Report
- Short summary for the user: what is new (plain words), tests, PR links and merge order, anything blocked.
- Update memory `qms-planning-progress.md` with the batch result.
