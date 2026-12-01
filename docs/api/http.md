# HTTP endpoints (apps/web prototype)

The prototype exposes Better Auth's routes and one scheduled-job route as an HTTP API. Screens use Next.js server actions, which are not a
public API and may change.

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/api/auth/sign-in/email` | `{ "email", "password" }` (JSON, `Origin` header required) | 200 + session cookie; 401 on wrong credentials |
| POST | `/api/auth/sign-out` | — (session cookie) | 200, session ended |
| GET | `/api/auth/get-session` | — (session cookie) | current session and user, or `null` |
| POST | `/api/auth/sign-up/email` | `{ "email", "password", "name" }` | **closed** in the app (400); users are provisioned by the administrator |

Other Better Auth routes are mounted under `/api/auth/*` by `toNextJsHandler`. See Better Auth 1.7 documentation.

Example:
```bash
curl -c cookies.txt -H "Content-Type: application/json" -H "Origin: http://localhost:3000" \
  -d '{"email":"author@demo.local","password":"demo-password-1"}' http://localhost:3000/api/auth/sign-in/email
```

Sign-up is closed (AUTH-REQ-004); invitations/user administration screens come later (Q-056).

## Scheduled job

| Method | Path | Headers | Result |
|---|---|---|---|
| GET | `/api/cron/daily` | `Authorization: Bearer <CRON_SECRET>` (sent by Vercel Cron) | 200 `{ ok, mail, events, training, activation, due }`: queued notifications are e-mailed (KER-REQ-176; failures are retried on later runs), pending domain events are delivered (e.g. to PEO), missing training is assigned (PEO-REQ-011), revisions whose effective date has come are made effective if their gate passes (DOC-REQ-026, 027), due items send reminders/escalations (KER-REQ-170..178); 401 without the secret or when `CRON_SECRET` is not set |

Vercel calls it daily at 00:30 UTC (06:00 IST) per `apps/web/vercel.json`. Both jobs are idempotent, so a repeated
call changes nothing.

## Notification links

| Method | Path | Result |
|---|---|---|
| GET | `/notifications/<id>` | signed-in user only: marks their notification read (KER-REQ-179) and redirects to its link; unknown ids go to `/notifications` |

Invitation and password-reset e-mails link to Better Auth's `GET /api/auth/reset-password/<token>?callbackURL=…`,
which checks the token and redirects to the app page `/reset-password?token=…` (AUTH-REQ-006, 007).

## Document PDF

| Method | Path | Result |
|---|---|---|
| GET | `/documents/<revisionId>/pdf` | signed-in users: `application/pdf` (inline, file name `<number> Rev NN.pdf`). Approved revisions: the stored approved copy (stored first if the approval job has not run yet), hash-checked; drafts: rendered fresh. Stamped "UNCONTROLLED WHEN PRINTED" with time and user; watermarked SUPERSEDED / OBSOLETE / WITHDRAWN. 409 with a message when no PDF can be given (e.g. file-based documents, failed integrity check). DOC-REQ-054, 060..062 |

