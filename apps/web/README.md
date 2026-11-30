# apps/web — local prototype UI

**Prototype.** Excluded from the 100% coverage gate by user decision (2026-11-30): it is a thin layer of screens and
server actions over tested packages (`@qms/kernel`, `@qms/doc`, `@qms/auth`). Proper UI tests come before real use.
Single demo tenant chosen by `QMS_TENANT_ID`; not for production.

```bash
pnpm --filter @qms/web seed   # creates database qms_local, demo tenant, users, DOC setup; writes .env.local
pnpm --filter @qms/web dev    # http://localhost:3000
```
