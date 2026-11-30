# HTTP endpoints (apps/web prototype)

The prototype exposes only Better Auth's routes as an HTTP API. Screens use Next.js server actions, which are not a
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
