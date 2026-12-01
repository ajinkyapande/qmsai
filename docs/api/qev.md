# `@qms/qev` API reference (Quality Events — part 1: nonconformance and CAPA)

Exported from `packages/plugins/qev/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/QEV.md](../requirements/QEV.md). A test fails if an export is missing from this page.

Refusals from gates carry the failing check's reason in `message` (e.g. "record the root-cause analysis first").
Open questions: severity classes and their approvers, Q-023 effectiveness-check delay (tenant settings, no defaults).

## Setup

### `qevManifest`
Validated manifest: id `qev`; permissions `qev.admin`, `qev.nc.raise`, `qev.nc.evaluate`, `qev.nc.disposition`,
`qev.nc.close`, `qev.capa.raise`, `qev.capa.work`, `qev.capa.verify`, `qev.capa.close`; workflows `qev.nc`,
`qev.capa`; publishes `qev.nc.closed`, `qev.capa.closed`; gates `qev.nc.closure`, `qev.capa.plan`,
`qev.capa.implemented`, `qev.capa.check_due`.

### `QEV_NC_WORKFLOW`
open → evaluated (signed, `qev.nc.evaluate`) → dispositioned (signed, `qev.nc.disposition` + the severity's
permission) → closed (signed, `qev.nc.close`, gate); cancel from open/evaluated with a reason. · QEV-REQ-003..005

### `QEV_CAPA_WORKFLOW`
investigation → plan_review (gate: RCA + action) → implementation (QA signs the plan; QA may return it) →
effectiveness (gate: no open action) → closure_review (QA signs "effective", gate: check date reached) or back to
investigation ("not effective", signed, reason) → closed (QA Head signs); cancel from investigation/plan_review.
· QEV-REQ-007, 008

### `installQev`
`installQev(client, { ncScheme, capaScheme, effectivenessDelayDays | null })` — needs `qev.admin`; schemes must
exist. Publishes both workflows and enables the plugin. · QEV-REQ-001

### `defineSeverity`
`defineSeverity(client, { code, name, dispositionPermission, capaRequired })` — needs `qev.admin`. Upsert, audited.
· QEV-REQ-001

## Nonconformance

### `raiseNc`
`raiseNc(client, { description, stage, product, lotRef?, quantity?, department?, severityCode, supplierRef? })` →
`{ ncId, number }` — needs `qev.nc.raise`. Notifies holders of `qev.nc.evaluate`. · QEV-REQ-002

### `getNc`
`getNc(client, ncId): Promise<NcView>` — the NCR with evaluation, disposition, rework data and linked CAPAs.

### `actOnNc`
`actOnNc(client, { gates, verifier }, { ncId, signature?, ...NcActionInput })` — `evaluate` (`investigationNeeded`,
`investigationNote` required when false, `externalParty?`, `customerNotification` + `fieldAction` required
post-delivery), `disposition` (`use_as_is` needs `justification` + `regulatoryConfirmed: true`; `rework` needs
`reworkProcedure`), `close`, `cancel` (`reason`). Returns `{ ok, status }` or `{ ok: false, code, message }`.
· QEV-REQ-003..005

### `recordReworkVerification`
`recordReworkVerification(client, { ncId, result, passed })` — needs `qev.nc.evaluate`; only for NCRs
dispositioned for rework. Closure requires `passed: true`. · QEV-REQ-004

### `listNcs`
`listNcs(client): Promise<NcListItem[]>` — the NCR register, newest first. · QEV-REQ-009

## CAPA

### `raiseCapa`
`raiseCapa(client, { kind, sourceType, sourceRef?, ncId?, problem, severityCode?, department?, ownerUserId })` →
`{ capaId, number }` — needs `qev.capa.raise`. With `ncId` the source type must be `nc` and the reference is the NCR
number. Notifies the owner. · QEV-REQ-006

### `getCapa`
`getCapa(client, capaId): Promise<CapaView>` — with root cause, check date, effectiveness note and actions.

### `setRootCause`
`setRootCause(client, { capaId, method: "5_why" | "fishbone" | "5m1e" | "other", rootCause })` — needs
`qev.capa.work`; investigation only. Audited before/after. · QEV-REQ-007

### `addCapaAction`
`addCapaAction(client, { capaId, description, ownerUserId, dueDate })` — needs `qev.capa.work`; during
investigation or implementation; due item with a reminder on the due date. · QEV-REQ-007

### `completeCapaAction`
`completeCapaAction(client, { actionId, evidence })` — the action owner or `qev.capa.verify`; during implementation.

### `actOnCapa`
`actOnCapa(client, { gates, verifier }, { capaId, action, signature?, reason?, checkDue?, note? })` — `complete` sets
the check date (tenant delay, else `checkDue` required) and schedules it; `effective` needs `note`; `not_effective`
needs `reason`, re-opens and notifies the owner; `close` publishes `qev.capa.closed`. · QEV-REQ-007, 008

### `listCapas`
`listCapas(client): Promise<CapaListItem[]>` — register with `overdue` (open action past due or check past due).

## Lists and history

### `listMyQualityTasks`
`listMyQualityTasks(client, userId): Promise<QualityTask[]>` — NCR steps by permission (disposition also by the
severity's permission), CAPA investigation for the owner, plan review / due effectiveness checks for QA, closure for
the QA Head, open actions for their owners. · QEV-REQ-009

### `qualityHistory`
`qualityHistory(client, recordId)` — audit events of an NCR or CAPA and its workflow. · QEV-REQ-009

### `registerQevGates`
`registerQevGates(gates)` — registers the four mandatory checks.

### Types
`Disposition`, `NcActionInput`, `NcActionResult`, `NcFields`, `NcListItem`, `NcStatus`, `NcView`, `CapaAction`,
`CapaActionResult`, `CapaFields`, `CapaListItem`, `CapaStatus`, `CapaView`, `QualityTask` — see the source.
