# End-to-end (browser) tests

These tests open the real application in Chrome and act like people in different roles: they type into forms, click
buttons, sign with passwords, and read what the screen says. They sit on top of the unit tests (which prove the logic)
and the HTTP smoke test (which proves each page and action works): they prove that **the screens, roles and
workflows work together as a user sees them**.

## Run them

```
pnpm --filter @qms/web e2e                 # reseeds the local demo, restarts the app, runs everything (about 5 minutes)
pnpm --filter @qms/web e2e -- e2e/design.spec.ts          # one file
pnpm --filter @qms/web e2e:only                            # run against the app already running (no reseed)
```

Needs: Google Chrome installed (the tests use it, so no browser download), PostgreSQL running (see CLAUDE.md), and Node 24.
**Always use `pnpm ... e2e` for a full run.** The tests create records and some change passwords; they assume the
freshly seeded demo users and data, and they must never be pointed at the live site or a database in use.
Failures keep a screenshot and a trace under `apps/web/.e2e-results.local/` (git-ignored); open a trace with
`npx playwright show-trace <trace.zip>`.

## What is covered

| File | Roles involved | What it proves |
|---|---|---|
| `auth.spec.ts` | all 7 | Sign-in page, wrong password and unknown e-mail refused, login required, sign-in/out for every role, no account probing on "forgot password", the scrolling menu keeps the account block visible |
| `rbac.spec.ts` | all 7 | **The role matrix:** the menu each role sees, that every module page opens for every role, which action buttons each role gets on each page, and that administration pages are for administrators only (others are sent to the dashboard with an explanation) |
| `documents.spec.ts` | author, checker, approver, reviewer, controller | Draft, section entry, incomplete submission refused, wrong password refused, submit (Prepared), a person cannot check their own document, return with a reason, check, approve (effective), signatures, PDF, audit trail |
| `training.spec.ts` | author, trainer | Question bank, training assigned by an approved SOP, a failed then a passed attempt, trainer verification, document shows who verified |
| `changes.spec.ts` | author, checker, reviewer, approver | Change control from request to closure: assessments, gate refusals, checklist, closure evidence |
| `suppliers.spec.ts` | author, checker, approver | Register, approval blocked without an agreement, agreement, approval, weighted evaluation, vendor list |
| `quality.spec.ts` | author, checker, reviewer, approver | NCR evaluate, disposition, mandatory CAPA, re-verification, close; CAPA root cause, plan, actions, effectiveness, QA Head closure |
| `complaints.spec.ts` | author, checker, approver | Complaint, investigation, reportability, regulatory report with deadline, response, closure |
| `audits.spec.ts` | approver, reviewer | Independence rule, checklist, finding, signed report raising a CAPA, closure waiting for the CAPA |
| `equipment.spec.ts` | reviewer, checker, approver | Register, calibration, out-of-tolerance, impact assessment, return to service |
| `production.spec.ts` | author, approver, checker (+ reviewer, checker for equipment) | Batch record hard stops, deviations, QA release, dispatch, **NCR puts the lot on hold**, **recall filled from traceability** |
| `design.spec.ts` | author, checker, approver | Design project from plan to completion, the completion gate's reasons, traceability, a design change |
| `governance.spec.ts` | author, approver, controller, admin | Policy and confirmation, objectives (red/green, correction reason), organisation and RACI, Management Representative, communication log, management review |
| `operations.spec.ts` | reviewer, approver | Environment readings, excursion, entry check, trend; validation of software, stage gate, revalidation on a new version |
| `admin.spec.ts` | admin and a new user | Invite by e-mail, first sign-in through the link, role change, disable and enable, resend invitation |
| `profile.spec.ts` | trainer | Rename, password rules, a real password change and back |

## What is not covered (yet)

- Importing existing SOPs from Word, retention rules, document access and external documents (administration pages).
- Advisory notices beyond the traceability fill (approval, issue, acknowledgements).
- Some refusal paths that the screens do not offer as buttons (those belong to the unit tests).
- Phones and tablets (the tests run at 1280 pixels wide).
- Dark mode, printing, and accessibility checks.
- Speed and load.

## How the tests are written

- **People are roles.** `session(browser, "author")` signs in as the demo author in a private browser context, so several
  roles can act in one test. Passwords are read from the git-ignored `apps/web/.demo-credentials.local`; they are never
  written into a test.
- **`submitForm(page, marker, values, signAs)`** finds the form that contains `marker` (a CSS selector, or a locator), fills
  fields by their `name`, ticks or selects by value or visible label, types the password of `signAs` into the signature
  field, submits, waits for the page the server redirects to, and returns the banner text. Assertions then check that
  text or the page.
- **Each file is a story** (`test.describe.configure({ mode: "serial" })`): the steps run in order and later steps use
  what earlier ones created. Names carry a short unique suffix so reruns do not collide.
- **A passing test describes today's behaviour.** The role matrix in `rbac.spec.ts` is deliberately explicit: if a role is
  meant to gain or lose a button, change that table on purpose.

## Add a test

1. Put it in the file for its module, or create `<module>.spec.ts`.
2. Reuse `session`, `submitForm`, and the helpers in `helpers.ts`.
3. Assert what a person sees (text, buttons present or absent, where they land), not the implementation.
4. Run `pnpm --filter @qms/web e2e -- e2e/<file>.spec.ts`, then the full suite once before committing.

## Things the tests found

See the pull request that added them. In short: the document page offers the "check" and "withdraw" forms to a user who
lacks the permission (the server refuses them with the missing permission, so it is a screen issue, not a security
gap), and "+ New document" is offered on the dashboard to every role.

## The realistic scenario (separate from the suite)
`e2e/realistic.scenario.ts` (config `e2e/scenario.config.ts`) is not part of `pnpm e2e`. It runs against a **clean company** and
fills every module with meaningful data through the screens, one person per job (see docs/deployment.md, "Loading realistic data").
It is also a test: 23 steps, locally and on the live demo, check that each role can do its work from first sign-in to the last tab.
