# `@qms/mgt` API reference (Management System — part 1: change control)

Exported from `packages/plugins/mgt/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user, except the subscriber. Requirement IDs refer to
[docs/requirements/MGT.md](../requirements/MGT.md). A test fails if an export is missing from this page.

MGT never imports DOC: it learns about effective revisions from DOC's `doc.revision.effective` event.

Notifications (in-app, through the kernel): `mgt.assessment_requested` to the assessors of each required function on
submit; `mgt.ready_for_disposition` / `mgt.ready_for_closure` to QA Heads; `mgt.action_assigned` to action owners;
`mgt.change_<status>` to the initiator on approve, reject, close and cancel.

## Setup

### `mgtManifest`
The validated plugin manifest: id `mgt`, permissions `mgt.admin`, `mgt.change.raise`, `mgt.change.assess`,
`mgt.change.approve`; workflow `mgt.change`; publishes `mgt.change.approved`, `mgt.change.closed`; subscribes to
`doc.revision.effective`; provides and consumes the gates `mgt.change.disposition` and `mgt.change.closure`.

### `MGT_CHANGE_WORKFLOW`
The default workflow definition: draft → assessment → implementation → closed, or rejected / cancelled. Submit,
approve, reject and close are e-signed; reject and cancel need a reason; approve and close run MGT's gates. A tenant
that wants the approver to differ from the initiator publishes its own version with a segregation-of-duties rule.
· MGT-REQ-003

### `installMgt`
`installMgt(client, { numberingScheme }): Promise<void>` — needs `mgt.admin`. Publishes the workflow, enables the
plugin and sets the numbering scheme for change numbers (must exist). Audited. · MGT-REQ-001

### `defineFunction`
`defineFunction(client, { key, name, roleKey })` — needs `mgt.admin`. An assessing function (e.g. QA, Production)
and the role whose holders assess for it. Upsert, audited. · MGT-REQ-001

### `defineChangeType`
`defineChangeType(client, { code, name, functions[], actionTemplate: { kind: "document" | "training" | "validation" | "other", title }[] })`
— needs `mgt.admin`. Every function must exist; at least one. Upsert, audited. · MGT-REQ-001

## Changes

### `raiseChange`
`raiseChange(client, ChangeFields): Promise<{ changeId, number }>` — needs `mgt.change.raise`. Fields: `typeCode`,
`title`, `description`, `reason`, `impacted[]`, `riskAssessment`, `targetDate` (YYYY-MM-DD), `resources`. Numbers the
change, copies the type's assessing functions onto it and starts its workflow. Audited. · MGT-REQ-002

### `editChange`
`editChange(client, { changeId, ...fields without typeCode })` — the initiator only, only while draft. Audited
with before/after. · MGT-REQ-002

### `getChange`
`getChange(client, changeId): Promise<ChangeView>` — the change with its assessments (function, assessor, impacts,
authority notification) and actions (kind, owner, due date, linked document, status, evidence). Throws for an
unknown id (also for another tenant's). · MGT-REQ-008

### `actOnChange`
`actOnChange(client, { gates, verifier }, { changeId, action: "submit" | "approve" | "reject" | "close" | "cancel", signature?, reason?, closureEvidence? }): Promise<ChangeActionResult>`
— runs a workflow transition and its side effects: submit notifies assessors; approve (gate: every assessment in)
generates the action checklist from the type's template (owner = initiator, due = target date) and publishes
`mgt.change.approved`; close (gate: no open action) needs `closureEvidence`, stores it and publishes
`mgt.change.closed`. Refusals come back as `{ ok: false, code, message }` (workflow refusal codes or
`evidence_required`). After close, reject or cancel the record is locked at database level. · MGT-REQ-003, 005, 007

### `assessChange`
`assessChange(client, verifier, { changeId, functionKey, qmsImpact, deviceImpact, authorityNotification, comments?, credentials }): Promise<AssessResult>`
— needs `mgt.change.assess` and the function's role. One signed assessment per function, append-only. Returns
`{ ok: true, complete }` (complete = all functions in, QA Heads notified) or a refusal code `not_in_assessment`,
`not_required`, `already_assessed`, `not_your_function`, `signature_rejected`. · MGT-REQ-004

### `changeAuditTrail`
`changeAuditTrail(client, changeId): Promise<ChangeAuditEntry[]>` — the change's audit events and those of its
workflow instance (transitions, signatures), oldest first, with actor name and reason. · MGT-REQ-008

### `listChanges`
`listChanges(client): Promise<ChangeListItem[]>` — the register, newest first, with type name, status, target date
and open-action count. · MGT-REQ-008

### `listMyChangeTasks`
`listMyChangeTasks(client, userId): Promise<ChangeTask[]>` — `assess` (functions the user holds, not yet assessed),
`act` (their open actions), `approve` / `close` (for QA Heads, when the gate would pass). · MGT-REQ-008

### Types
`ChangeAction`, `ChangeActionResult`, `ChangeAuditEntry`, `ChangeFields`, `ChangeListItem`, `ChangeTask`, `ChangeView`, `AssessResult` —
see the source.

## Actions

### `addAction`
`addAction(client, { changeId, kind, title, ownerUserId, dueDate, docNumber? }): Promise<string>` — the initiator or a
QA Head, while the change is in implementation; the owner must be active. Schedules a due item (reminders 7 and 0
days before) and notifies the owner. Audited. · MGT-REQ-005

### `completeAction`
`completeAction(client, { actionId, evidence })` — the owner or a QA Head; evidence required. Closes the due item;
when no action is open, QA Heads are notified. Audited. · MGT-REQ-005

### `cancelAction`
`cancelAction(client, { actionId, reason })` — needs `mgt.change.approve`; reason required. Audited. · MGT-REQ-005

### `mgtSubscriber`
Event subscriber for `doc.revision.effective`: completes the open actions that name that document number on changes
approved before the event, with evidence "`<doc> Rev NN effective <date>`". · MGT-REQ-006

### `registerMgtGates`
`registerMgtGates(gates: GateRegistry)` — registers the mandatory checks `mgt.assessments_complete` (gate
`mgt.change.disposition`) and `mgt.actions_finished` (gate `mgt.change.closure`). Every app that runs MGT
transitions must call it. · MGT-REQ-004, 007

## Quality policy (MGT-REQ-010, 011)

### `publishQualityPolicy`
`publishQualityPolicy(client, verifier, { statement, reviewDueDate?, credentials }): Promise<PublishPolicyResult>` —
needs `mgt.policy.approve`. Adds the next policy version signed "Quality policy approved" (append-only), audits it and
notifies every active user (`mgt.policy_published`, link `/policy`). Returns `{ ok: true, version }` or
`{ ok: false, code: "signature_rejected" }`.

### `qualityPolicyVersions`
`qualityPolicyVersions(client): Promise<PolicyVersion[]>` — every version, newest (= current) first, with publisher
and review-due date.

### `acknowledgePolicy`
`acknowledgePolicy(client, { version })` — the signed-in user confirms they have read and understood the current
version. Idempotent; only the current version; audited once.

### `policyAcknowledgements`
`policyAcknowledgements(client)` — `{ version, confirmed[], pending[] }` over active users for the current version,
or `null` when no policy is published.

## Quality objectives (MGT-REQ-012..015)

### `configureObjectives`
`configureObjectives(client, { amberBandPercent | null, escalateAfterRedPeriods | null, escalateToPermission | null })`
— needs `mgt.objective.manage`. Optional rating rules (Q-035): an amber band in percent of the target, and
notification of the holders of a permission after N consecutive red periods (both or neither). Audited.

### `defineObjective`
`defineObjective(client, ObjectiveFields): Promise<string>` — needs `mgt.objective.manage`. Fields: `ref` (unique),
`statement`, `metric`, `unit`, `direction` (`higher` / `lower` is better), `target`, `ownerUserId` (active),
`department?`, `period` (`monthly` | `quarterly` | `half_yearly` | `yearly`), `startDate`, `endDate`. Audited.

### `updateObjective`
`updateObjective(client, { objectiveId, reason, active?, ...fields without ref })` — needs `mgt.objective.manage`;
reason required; `active: false` retires it. Audited with before/after.

### `recordMeasurement`
`recordMeasurement(client, { objectiveId, periodStart, actual, comment?, reason? }): Promise<Rating>` — the owner or
a holder of `mgt.objective.manage`; active objectives, period inside the timeline. A second value for the same period
is a correction and needs `reason`; values are append-only. May notify (`mgt.objective_red`) per the settings.

### `rate`
`rate({ direction, target }, actual, amberBandPercent | null): Rating` — `green` when the target is met; otherwise
`amber` within the band, else `red`.

### `getObjective`
`getObjective(client, objectiveId): Promise<ObjectiveView>` — the objective with every measurement (corrections
flagged `current: false` on the replaced value) and its latest current value.

### `objectivesDashboard`
`objectivesDashboard(client): Promise<ObjectiveSummary[]>` — active objectives by reference with latest value, rating
and the ratings of the last six periods.

### Types
`PolicyVersion`, `PublishPolicyResult`, `Measurement`, `ObjectiveFields`, `ObjectiveSettings`, `ObjectiveSummary`,
`ObjectiveView`, `Rating` — see the source.

## Organisation, responsibilities and communication (MGT-REQ-020..024)

### `definePosition`
`definePosition(client, { key, title, department?, reportsTo?, roleKeys[], holderIds[] })` — needs `mgt.org.manage`.
Upsert. Refuses unknown roles or positions, inactive holders and reporting loops. Audited before/after.

### `defineProcess`
`defineProcess(client, { key, name })` — needs `mgt.org.manage`. A process (row) of the RACI matrix. Audited.

### `setRaci`
`setRaci(client, { processKey, letters: { positionKey: "R" | "A" | "C" | "I" } })` — needs `mgt.org.manage`.
Replaces the letters of one process. Audited before/after.

### `organisation`
`organisation(client): Promise<Organisation>` — positions (with holders and, per holder, the position's roles they
lack), processes and the RACI matrix.

### `approveOrganisation`
`approveOrganisation(client, verifier, { reason, credentials }): Promise<SignedResult<{ version }>>` — needs
`mgt.org.approve`. Stores the current organisation as the next signed, read-only version.

### `organisationVersions`
`organisationVersions(client): Promise<OrgVersion[]>` — approved versions with their snapshots, newest first.

### `appointManagementRepresentative`
`appointManagementRepresentative(client, verifier, { userId, startDate, credentials })` — needs
`mgt.policy.approve`; the appointee must be active. Signed "Management Representative appointed"; append-only.

### `managementRepresentatives`
`managementRepresentatives(client): Promise<MrAppointment[]>` — appointment history, newest start first; `current`
marks the latest appointment that has started.

### `recordCommunication`
`recordCommunication(client, { occurredOn, kind: "meeting" | "notice" | "other", subject, participantIds[], summary, decisions?, correctsId?, correctionReason? }): Promise<string>`
— needs `mgt.comm.log`. Append-only; a correction names the corrected entry and a reason. Audited.

### `listCommunications`
`listCommunications(client): Promise<CommunicationEntry[]>` — the log, newest first, with participant names and
`correctedById` on corrected entries. Any signed-in user.

### More types
`CommunicationEntry`, `MrAppointment`, `Organisation`, `OrgVersion`, `PositionInput`, `PositionView`, `SignedResult` —
see the source.

## Management review (MGT-REQ-030..035)

### `MGT_REVIEW_WORKFLOW`
planned → held (the chair signs "Management review minutes approved"; gate `mgt.review.minutes`: every input has data
or a note, at least one output) → closed (`mgt.review.prepare`; gate `mgt.review.closure`: no open action); cancel a
planned review with a reason.

### `REVIEW_INPUTS`
The twelve required inputs of ISO 13485 5.6.2 (a–l) with their titles.

### `REVIEW_OUTPUTS`
The four outputs of ISO 13485 5.6.3 (a–d) with their titles.

### `configureReviews`
`configureReviews(client, { reviewScheme, intervalMonths | null })` — needs `mgt.admin`; MGT installed. With an
interval, holding a review schedules the next one (reminders 30 and 0 days before). · MGT-REQ-030

### `planReview`
`planReview(client, { title, plannedDate, periodFrom, periodTo, chairUserId, attendeeIds[] })` → `{ reviewId, number }`
— needs `mgt.review.prepare`; the chair must hold `mgt.review.approve`. Creates sections a–l; tells the chair.

### `getReview`
`getReview(client, reviewId): Promise<ReviewView>` — pack (lines per section with source, notes), outputs with
actions, minutes.

### `compileReviewInputs`
`compileReviewInputs(client, { reviewId, providers: ReviewInputProvider[] })` → line counts per clause — needs
`mgt.review.prepare`; planned reviews. Runs MGT's own providers (objectives → e, previous review actions → i,
changes → j) and the app's (`{ clause, source, collect(client, { from, to }) }`); replaces earlier lines, keeps notes.

### `setInputNotes`
`setInputNotes(client, { reviewId, clause, notes })` — needs `mgt.review.prepare`; planned reviews; empty clears.

### `addReviewOutput`
`addReviewOutput(client, { reviewId, clause: "a" | "b" | "c" | "d", decision })` — needs `mgt.review.prepare`;
planned reviews.

### `addReviewAction`
`addReviewAction(client, { reviewId, outputId, description, ownerUserId, dueDate })` — needs `mgt.review.prepare`;
planned or held reviews; reminder on the due date.

### `completeReviewAction`
`completeReviewAction(client, { actionId, evidence })` — the owner or `mgt.review.prepare`.

### `actOnReview`
`actOnReview(client, { gates, verifier }, { reviewId, action: "hold" | "close" | "cancel", signature?, minutes?, reason? })`
— `hold` only by the chair, with minutes; publishes `mgt.review.held`.

### `listReviews`
`listReviews(client): Promise<ReviewListItem[]>` — newest planned date first, with open actions.

### `listMyReviewActions`
`listMyReviewActions(client, userId)` — open actions of held reviews owned by the user.

### Review types
`InputClause`, `OutputClause`, `ReviewAction`, `ReviewActionResult`, `ReviewInputProvider`, `ReviewListItem`,
`ReviewStatus`, `ReviewView` — see the source.
