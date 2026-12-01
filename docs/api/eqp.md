# `@qms/eqp` API reference (Equipment, Calibration & Environment — part 1)

Exported from `packages/plugins/eqp/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/EQP.md](../requirements/EQP.md). A test fails if an export is missing from this page.

## Setup

### `eqpManifest`
Validated manifest: id `eqp`; permissions `eqp.admin`, `eqp.equipment.manage`, `eqp.calibrate`, `eqp.maintain`,
`eqp.impact.assess`; workflow `eqp.equipment`; publishes `eqp.equipment.status_changed`; gate `eqp.equipment.return`.

### `EQP_EQUIPMENT_WORKFLOW`
in_service ↔ out_of_service → retired. `remove`, `fail_calibration`, `breakdown`, `retire` need a reason; `return` is
signed and gated (calibration not overdue, no open impact assessment). · EQP-REQ-007

### `installEqp`
`installEqp(client, { scheme, reminderDays[] })` — needs `eqp.admin`. Numbering and reminder days before due dates.

## Register

### `registerEquipment`
`registerEquipment(client, EquipmentFields)` → `{ equipmentId, number }` — needs `eqp.equipment.manage`. Fields: name,
kind (`process` | `measuring` | `utility` | `facility`), location, manufacturer?, model?, serial?, responsibleUserId,
range? / accuracy? (required for measuring), traceability?, calibrationMonths?, maintenanceMonths?, calibrationDue?,
maintenanceDue? (default today when an interval is given). Schedules reminders to the responsible person.

### `updateSchedule`
`updateSchedule(client, { equipmentId, calibrationMonths | null, maintenanceMonths | null, calibrationDue | null, maintenanceDue | null, reason })`
— needs `eqp.equipment.manage`; interval and date go together. Audited before / after.

### `getEquipment`
`getEquipment(client, equipmentId): Promise<EquipmentView>` — with calibrations, maintenance and impact assessments.

### `listEquipment`
`listEquipment(client): Promise<EquipmentListItem[]>` — with `flag` ok / due_soon (within the largest reminder day) /
overdue / out_of_service / retired and open assessments.

### `equipmentHistory`
`equipmentHistory(client, equipmentId)` — audit events of the equipment and its workflow.

## Calibration and maintenance

### `recordCalibration`
`recordCalibration(client, { gates, verifier }, { equipmentId, performedOn, provider, certificateRef, asFoundOk, asLeft, notes?, credentials })`
— needs `eqp.calibrate`; signed "Calibration recorded"; next due from the interval. `asFoundOk: false` takes the
equipment out of service and opens an impact assessment. Returns `{ ok, calibrationId, nextDue, assessmentId }`.

### `recordMaintenance`
`recordMaintenance(client, { gates, verifier }, { equipmentId, kind: "preventive" | "breakdown", performedOn, description, rootCause?, productImpact? })`
— needs `eqp.maintain`. Preventive sets the next due date; a breakdown needs root cause and product impact and takes
the equipment out of service.

### `openOverdueAssessment`
`openOverdueAssessment(client, { equipmentId })` — needs `eqp.impact.assess`; one open assessment at a time.

### `assessImpact`
`assessImpact(client, verifier, { assessmentId, periodFrom, periodTo, affected, conclusion, ncrRef?, credentials })` —
needs `eqp.impact.assess`; signed "Impact assessed — validity of previous results"; then frozen. · EQP-REQ-005

## Status

### `actOnEquipment`
`actOnEquipment(client, { gates, verifier }, { equipmentId, action: "remove" | "return" | "retire", reason?, signature? })`
— refusals carry the gate's reason. Retiring cancels the reminders.

### `equipmentStatus`
`equipmentStatus(client, { equipmentId, on? }): Promise<UsableStatus>` — `usable`, `calibration_overdue`,
`out_of_service` or `retired` on a date (default today). For other modules through the app.

### `registerEqpGates`
`registerEqpGates(gates)` — registers the mandatory check for `eqp.equipment.return`.

### Types
`EquipmentAction`, `EquipmentFields`, `EquipmentListItem`, `EquipmentState`, `EquipmentView`, `SignedResult`,
`UsableStatus` — see the source.

## Environment monitoring (EQP-REQ-010..015)

### `defineArea`
`defineArea(client, { key, name, classification?, checklist?[] })` — needs `eqp.admin`. A monitored area and its
entry checklist questions. Upsert, audited.

### `defineParameter`
`defineParameter(client, { key, areaKey, name, unit?, alertLow, alertHigh, actionLow, actionHigh })` — needs
`eqp.admin`; limits nullable; alert limits must lie inside action limits. Upsert, audited (Q-029).

### `rateReading`
`rateReading(limits, value): ReadingRating` — `action` when outside an action limit, `alert` when outside an alert
limit, else `ok`.

### `recordReading`
`recordReading(client, { parameterKey, value, takenAt, sourceRef?, correctsId?, reason? })` →
`{ readingId, rating, excursionId }` — needs `eqp.monitor`; append-only; a correction needs `correctsId` + `reason`.
Beyond a limit: opens an excursion, notifies `eqp.excursion.disposition` holders; action level publishes
`eqp.excursion.action`.

### `getExcursion`
`getExcursion(client, excursionId): Promise<ExcursionView>` — with the reading, area and disposition.

### `listExcursions`
`listExcursions(client)` — open first, then newest.

### `disposeExcursion`
`disposeExcursion(client, verifier, { excursionId, impact, affectedBatches, actions, ncrRef?, credentials })` — needs
`eqp.excursion.disposition`; action level needs `ncrRef`; signed "Excursion dispositioned"; then frozen.

### `recordEntryCheck`
`recordEntryCheck(client, { areaKey, person, answers })` → `{ admitted }` — needs `eqp.monitor`; every checklist
question answered; any `false` refuses entry. Append-only.

### `listAreas`
`listAreas(client): Promise<AreaView[]>` — areas with parameters (limits, latest reading) and the last 10 entry checks.

### `parameterTrend`
`parameterTrend(client, { parameterKey, from, to })` — the parameter with its limits and the readings in the period,
oldest first, corrected readings flagged.

### Environment types
`AreaView`, `ExcursionView`, `ParameterInput`, `ReadingRating` — see the source.
