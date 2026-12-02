# `@qms/ddv` API reference (Design control — part 1: design projects)

Exported from `packages/plugins/ddv/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/DDV.md](../requirements/DDV.md). A test fails if an export is missing from this page.

Whether design control applies at all (Q-009) is the tenant's decision: the plugin is enabled per tenant.

### `ddvManifest`
Manifest: id `ddv`; permissions `ddv.admin`, `ddv.manage`, `ddv.review`, `ddv.approve`; workflow `ddv.project`; publishes
`ddv.project.status_changed` and `ddv.change.approved`; gate `ddv.project.complete`.

### `DDV_PROJECT_WORKFLOW`
planning → development (`approve_plan`, signed "Design plan approved") → completed (`complete`, signed, gated);
`cancel` (reason) from planning or development. · DDV-REQ-011

### `installDdv`
`installDdv(client, { scheme })` — needs `ddv.admin`. · DDV-REQ-001

### `createProject`
`createProject(client, ProjectFields)` → `{ projectId, number }` — needs `ddv.manage`. Fields: `name`, `intendedUse`,
`managerUserId`, `plan` (`stages[]` of `{ name, reviewPoint }`, `responsibilities`, `resources`, `notes?`),
`riskFileRef?`. · DDV-REQ-002

### `getProject`
`getProject(client, projectId): Promise<ProjectView>` — the design file: plan, inputs (with outputs and latest
verification), outputs, reviews, verifications, validations, transfers and changes, with signers. · DDV-REQ-012

### `listProjects`
`listProjects(client)` — the register with counts of approved and verified inputs. · DDV-REQ-012

### `addInput`
`addInput(client, { projectId, ref, kind, requirement, source })` → `{ inputId }` — needs `ddv.manage`; project in planning
or development. · DDV-REQ-003

### `approveInput`
`approveInput(client, deps, { inputId, credentials })` — needs `ddv.approve`; signs "Design input approved". · DDV-REQ-003

### `supersedeInput`
`supersedeInput(client, { inputId, reason, ref, kind, requirement, source })` → `{ inputId }` — an approved input becomes
superseded; the new one is a draft. Needs `ddv.manage`. · DDV-REQ-003

### `addOutput`
`addOutput(client, { projectId, ref, description, documentRef, acceptanceCriteria, covers[] })` → `{ outputId }` — `covers`
are approved inputs of the project. Needs `ddv.manage`. · DDV-REQ-004

### `approveOutput`
`approveOutput(client, deps, { outputId, credentials })` — needs `ddv.approve`. · DDV-REQ-004

### `supersedeOutput`
`supersedeOutput(client, { outputId, reason, ref, description, documentRef, acceptanceCriteria, covers[] })` — needs
`ddv.manage`. · DDV-REQ-004

### `recordReview`
`recordReview(client, deps, { projectId, stage, participants[], findings, decision, credentials })` — signed; stage is one of
the plan's; decision `proceed` or `actions_required`. Needs `ddv.review`; project in development. · DDV-REQ-005

### `recordVerification`
`recordVerification(client, deps, { inputId, method, criteria, sampleRationale, protocolRef, reportRef, performedOn, passed,
summary, credentials })` — signed, of an approved input. Needs `ddv.review`. · DDV-REQ-006

### `recordValidation`
`recordValidation(client, deps, { projectId, representativeProduct, rationale, evaluationRef?, reportRef, performedOn, passed,
summary, credentials })` — signed. Needs `ddv.review`. · DDV-REQ-007

### `recordTransfer`
`recordTransfer(client, deps, { projectId, item, passed, notes, credentials })` — signed. Needs `ddv.manage`. · DDV-REQ-008

### `proposeChange`
`proposeChange(client, { projectId, description, significance, effectDelivered, effectRisk, needsVerification,
needsValidation, changeRef? })` → `{ changeId, seq }` — needs `ddv.manage`; project in development or completed. · DDV-REQ-009

### `decideChange`
`decideChange(client, deps, { changeId, decision, reason, credentials })` — approve or reject, signed; approval publishes
`ddv.change.approved`. Needs `ddv.approve`. · DDV-REQ-009

### `approvePlan`
`approvePlan(client, deps, { projectId, credentials })` — signed; development starts. Needs `ddv.approve`. · DDV-REQ-002

### `completeProject`
`completeProject(client, deps, { projectId, credentials })` — signed, through the gate. Returns `{ ok, status }` or
`{ ok: false, code, message }` with the reasons. · DDV-REQ-010

### `cancelProject`
`cancelProject(client, deps, { projectId, reason })` — needs `ddv.manage`. · DDV-REQ-011

### `traceability`
`traceability(client, projectId)` — per approved input: its approved outputs and its latest verification result. · DDV-REQ-012

### `projectHistory`
`projectHistory(client, projectId)` — audit events of the project, its inputs, outputs and changes. · DDV-REQ-012

### `registerDdvGates`
`registerDdvGates(gates)` — registers `ddv.design_file_complete` on `ddv.project.complete` (mandatory). · DDV-REQ-010
