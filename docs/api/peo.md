# `@qms/peo` API reference (Training & Competence)

Exported from `packages/plugins/peo/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user, except the subscriber and the job. Requirement IDs refer
to [docs/requirements/PEO.md](../requirements/PEO.md). A test fails if an export is missing from this page.

PEO never imports DOC: it learns about revisions from DOC's events and answers DOC through the gate
`doc.revision.make_effective`.

Notifications (PEO-REQ-041, in-app and e-mail through the kernel Notifier): `peo.training_assigned` to the trainee
when an assignment is created; `peo.training_to_verify` to trainers (not the trainee) after a pass or acknowledgement;
`peo.training_completed` to the trainee after verification.

## Setup

### `peoManifest`
The validated plugin manifest: id `peo`, permissions `peo.admin`, `peo.assessment.author`, `peo.training.verify`;
subscribes to `doc.revision.approved / effective / superseded / obsoleted`; publishes `peo.training.completed`;
provides a check for the gate `doc.revision.make_effective`.

### `installPeo`
`installPeo(client): Promise<void>` — needs `peo.admin`. Enables PEO for the tenant. · PEO-REQ-050

### `configureTraining`
`configureTraining(client, { assignOn: "approved" | "effective", effectivityRequiresTraining, passMarkPercent, maxAttempts | null, dueDays, reminderDays[] })`
— needs `peo.admin`. The tenant's training rules (Q-001, Q-040). There are no defaults: until this is called nothing
is assigned or graded. Refuses `effectivityRequiresTraining` with `assignOn: "effective"` (nobody could be trained in
time). Audited. · PEO-REQ-001

### `trainingSettings`
`trainingSettings(client): Promise<TrainingSettings | null>` — the current rules, or `null` while not configured.

### `setMatrixRule`
`setMatrixRule(client, { documentTypeCode, department, roleKeys[] })` — needs `peo.admin`. Holders of these roles must
be trained on revisions of that type in that department (`"*"` = every department). Replaces the rule's roles; an
empty list removes it. Audited with before/after. · PEO-REQ-002

## Assignment

### `peoSubscriber`
Kernel event subscriber (pass it to [`dispatchEvents`](kernel.md#dispatchevents)). On `doc.revision.approved` /
`effective` it records the revision and, at the configured point and if training is required, gives everyone the
matrix names one assignment (with a due item, title "Training on <number> Rev NN", link `/training/<id>`). On
`superseded` / `obsoleted` it cancels open assignments and their due items; completed ones stay. Redelivery is
harmless. · PEO-REQ-010, 012

### `reconcileAssignments`
`reconcileAssignments(pool, tenantId): Promise<{ assigned }>` — daily job: creates missing assignments, e.g. for users
who received a matrix role later or after a late configuration. Idempotent. · PEO-REQ-011

## Question bank

### `setQuestionBank`
`setQuestionBank(client, { revisionId, questions: QuestionInput[] }): Promise<count>` — needs `peo.assessment.author`.
Replaces the bank. Question = `{ kind: "true_false", text, keyTrue, marks }` or `{ kind: "fill_in", text, accepted[], marks }`.
Refuses missing keys, fill-ins without an accepted answer, duplicate texts (ignoring case/spaces), revisions PEO has
not seen or that are closed, and any change once an assessment has been attempted. Audited. · PEO-REQ-020

### `getQuestionBank`
`getQuestionBank(client, revisionId): Promise<BankQuestion[]>` — needs `peo.assessment.author`. The bank **with** keys,
for trainers.

### `copyQuestionBank`
`copyQuestionBank(client, revisionId): Promise<count>` — needs `peo.assessment.author`. Copies the bank of the previous
revision of the same document; throws if there is none. · PEO-REQ-020

## Taking training

### `getAssessment`
`getAssessment(client, assignmentId): Promise<AssessmentView>` — only the trainee. Questions **without** keys, mode
(`assessment`, or `acknowledgement` when the revision has no bank), previous attempts, pass mark, attempts left
(`null` = unlimited). · PEO-REQ-021, 022

### `submitAssessment`
`submitAssessment(client, verifier, { assignmentId, answers: { [questionId]: true | false | "text" }, credentials }): Promise<AttemptResult>`
— only the trainee. Grades (true/false exactly; fill-in ignoring case and spaces; unanswered = 0) and signs
"Trained — assessment submitted" over the answers. Result `{ ok: true, attemptNo, passed, score, maxScore, percent }`.
Refusals: `not_open`, `already_passed`, `attempts_exhausted`, `no_questions`, `signature_rejected`. Throws while
training is not configured. Attempts are permanent. · PEO-REQ-021

### `acknowledgeTraining`
`acknowledgeTraining(client, verifier, { assignmentId, credentials }): Promise<AttemptResult>` — only the trainee, only
for a revision without a bank. Signs "Read and understood". Refusals as above plus `assessment_required`. · PEO-REQ-022

### `verifyTraining`
`verifyTraining(client, verifier, { assignmentId, credentials }): Promise<VerifyResult>` — needs `peo.training.verify`.
Signs "Training verified" for the passed attempt; completes the assignment, closes its due item, publishes
`peo.training.completed` (`assignmentId, userId, documentId, revisionId, docNumber, revisionNo`). Refusals:
`not_open`, `self_verification` (trainees never verify themselves), `not_passed`, `signature_rejected`. · PEO-REQ-023

## Interlock and status

### `registerPeoGates`
`registerPeoGates(gates: GateRegistry): void` — registers check `peo.trained` on `doc.revision.make_effective`. Passes
unless the tenant requires training before effectivity; then fails while anyone the matrix names has not completed
training on that revision (reason lists names), or before PEO has seen the revision. Fails while training is not
configured. · PEO-REQ-030

### `trainingStatus`
`trainingStatus(client, { userId, documentId }): Promise<{ status, revisionId }>` — TrainingStatusProvider port:
`trained`, `in_training`, `not_assigned`, `not_required` or `no_effective_revision` for the document's current
effective revision. · PEO-REQ-030

## Lists

### `listMyTraining`
`listMyTraining(client, userId): Promise<TrainingItem[]>` — the user's open training, earliest due first, with
`overdue`, `stage` (`to_do` / `awaiting_verification`) and attempt count. · PEO-REQ-040

### `listVerificationQueue`
`listVerificationQueue(client, userId)` — passed training waiting for verification (with trainee name), excluding the
user's own; empty without `peo.training.verify`. · PEO-REQ-040

### `revisionTrainingRecord`
`revisionTrainingRecord(client, revisionId): Promise<TrainingRecordRow[]>` — everyone assigned to a revision: status,
due date, attempts, best percentage, completion time and verifier. · PEO-REQ-040
