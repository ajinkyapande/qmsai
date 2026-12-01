# API documentation

| Package | Reference | What it is |
|---|---|---|
| `@qms/kernel` | [kernel.md](kernel.md) | Tenancy, audit trail, users/roles, numbering, events, gates, e-signatures, workflow engine, due dates, notifications, files, forms, plugin manifests |
| `@qms/doc` | [doc.md](doc.md) | Document & records control plugin |
| `@qms/peo` | [peo.md](peo.md) | Training & competence plugin |
| `@qms/email` | [email.md](email.md) | E-mail adapter (Resend) for notifications and invitations |
| `@qms/storage` | [storage.md](storage.md) | Object storage adapter (Supabase Storage) |
| `@qms/auth` | [auth.md](auth.md) | Better Auth adapter (login, password re-check for e-signatures) |
| HTTP | [http.md](http.md) | Endpoints of the local prototype app |

Every exported function and constant of each package is documented; a test in each package compares the exports with
these pages and fails when one is missing. For how to use the app, see [../user-guide/](../user-guide/).
