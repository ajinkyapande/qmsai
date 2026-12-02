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
`{ ncId, number }` — needs `qev.nc.raise`. Notifies holders of `qev.nc.evaluate`. When `lotRef` is the number of a
registered kernel lot that is not rejected, the lot is put on hold (source `qev.nc`, reference = the NCR number) until
the NCR ends. · QEV-REQ-002, 016

### `getNc`
`getNc(client, ncId): Promise<NcView>` — the NCR with evaluation, disposition, rework data and linked CAPAs, and `lot`
(`{ lotId, lotNumber, status, onHold }`, or `null` when the lot is not registered). · QEV-REQ-016

### `actOnNc`
`actOnNc(client, { gates, verifier }, { ncId, signature?, ...NcActionInput })` — `evaluate` (`investigationNeeded`,
`investigationNote` required when false, `externalParty?`, `customerNotification` + `fieldAction` required
post-delivery), `disposition` (`use_as_is` needs `justification` + `regulatoryConfirmed: true`; `rework` needs
`reworkProcedure`), `close`, `cancel` (`reason`). Closing lifts the lot hold and, for the dispositions reject and return
to supplier, also rejects the lot; cancelling lifts the hold. Returns `{ ok, status }` or `{ ok: false, code, message }`.
· QEV-REQ-003..005, 016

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

## Internal audit (QEV-REQ-010..015)

### `QEV_AUDIT_WORKFLOW`
planned → in_progress (assigned auditor signs "Auditor independence declared") → reported (auditor signs the report)
→ closed (QA Head, `qev.audit.manage`, gate `qev.audit.closure`: every CAPA from the audit closed); cancel from
planned with a reason.

### `configureAudits`
`configureAudits(client, { auditScheme })` — needs `qev.admin`; QEV must be installed. Sets the audit numbering and
publishes the audit workflow.

### `planAudit`
`planAudit(client, { title, kind, scope, clauses[], plannedDate, auditorUserId, auditeeDepartment, auditeeIds[] })`
→ `{ auditId, number }` — needs `qev.audit.manage`. The auditor must hold `qev.audit.perform` and must not be an
auditee (also enforced by a database check). Notifies the auditor. · QEV-REQ-010, 011

### `getAudit`
`getAudit(client, auditId): Promise<AuditView>` — the audit with auditees, checklist and findings (with CAPA number and
status).

### `addChecklistItem`
`addChecklistItem(client, { auditId, question, reference? })` — the assigned auditor, while planned or in progress.

### `answerChecklistItem`
`answerChecklistItem(client, { itemId, result: "conforms" | "observation" | "minor_nc" | "major_nc", evidence })` —
the assigned auditor, in progress. Audited.

### `addFinding`
`addFinding(client, { auditId, grade, description, reference? })` — the assigned auditor, in progress. Audited.

### `actOnAudit`
`actOnAudit(client, { gates, verifier }, { auditId, action: "start" | "report" | "close" | "cancel", signature?, reason?, summary? })`
→ `{ ok, status, capasRaised }` or a refusal. `report` needs a summary and every checklist item answered; it raises a
corrective CAPA (source audit, owner = first auditee) per minor or major NC and notifies the auditees. `close`
publishes `qev.audit.closed`.

### `auditProgramme`
`auditProgramme(client, year): Promise<ProgrammeItem[]>` — audits planned in that year with status, `overdue`
(planned, date passed), findings by grade and open CAPAs.

### Audit types
`AuditAction`, `AuditActionResult`, `AuditPlan`, `AuditStatus`, `AuditView`, `Grade`, `ProgrammeItem` — see the
source.
