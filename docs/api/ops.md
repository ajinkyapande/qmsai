# `@qms/ops` API reference (Production & Traceability — part 1)

Exported from `packages/plugins/ops/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/OPS.md](../requirements/OPS.md). A test fails if an export is missing from this page.

Lot status lives in the kernel ([`setLotStatus`](kernel.md#setlotstatus)); OPS decides. Checks against other plugins
(equipment calibrated, process validated) come in as `StepCheck` functions the app composes.

### `opsManifest`
Validated manifest: id `ops`; permissions `ops.admin`, `ops.batch.open`, `ops.batch.record`, `ops.deviation.resolve`,
`ops.release`, `ops.dispatch`; workflow `ops.batch`; publishes `ops.batch.released`, `ops.batch.rejected`,
`ops.dispatch.recorded`; gate `ops.batch.release`.

### `OPS_BATCH_WORKFLOW`
in_progress → completed → released (QA signs, gated) / rejected (QA signs, reason); cancel an open batch (reason).

### `installOps`
`installOps(client, { scheme })` — needs `ops.admin`; the batch / lot numbering. · OPS-REQ-001

### `defineProduct`
`defineProduct(client, { code, name })` — needs `ops.admin`. Upsert, audited.

### `defineRoute`
`defineRoute(client, { productCode, steps[] }): Promise<number>` — needs `ops.admin`; new version. Step: key, name,
kind (`operation` | `check`), parameters[{ name, unit?, min?, max? }], equipmentRequired?, validatedItem?.

### `openBatch`
`openBatch(client, { productCode, plannedQuantity, unit })` → `{ batchId, number }` — needs `ops.batch.open`; current
route version; registers the kernel lot (quarantine). · OPS-REQ-002

### `getBatch`
`getBatch(client, batchId): Promise<BatchView>` — the device history record: route steps, records with values,
operators and equipment, deviations, materials, quantities, decision, dispatches, next step. · OPS-REQ-007

### `recordStep`
`recordStep(client, { verifier, checks: StepCheck[] }, { batchId, stepKey, values, equipment[], notes?, credentials })`
— needs `ops.batch.record`; the next step only; every parameter valued; equipment when required; all checks pass;
signed "Step performed — <step>". Out-of-range values become deviations and notify `ops.deviation.resolve` holders.
Returns `{ ok, deviations }` or a refusal. · OPS-REQ-003, 004

### `StepCheck`
`(client, { step, equipment, on }) => Promise<string[]>` — problems found; empty when fine.

### `resolveDeviation`
`resolveDeviation(client, { deviationId, decision, ncrRef })` — needs `ops.deviation.resolve`; once; audited.

### `recordMaterial`
`recordMaterial(client, { batchId, materialLot, item, quantity, unit })` — needs `ops.batch.record`; open or completed
batches; append-only. · OPS-REQ-008

### `completeBatch`
`completeBatch(client, { gates, verifier }, { batchId, producedQuantity, rejectedQuantity })` — after the last step.
· OPS-REQ-005

### `decideBatch`
`decideBatch(client, { gates, verifier }, { batchId, action: "release" | "reject" | "cancel", reason?, credentials? })`
— release (gated: deviations resolved, lot free of holds) and reject are signed by `ops.release` and set the kernel
lot status with the signature; cancel (`ops.batch.open`, reason) rejects the lot. · OPS-REQ-006

### `recordDispatch`
`recordDispatch(client, { batchId, customer, quantity, shippedOn, documentRef? })` — needs `ops.dispatch`; only
usable lots; not more than produced; publishes `ops.dispatch.recorded`. · OPS-REQ-008

### `traceMaterialForward`
`traceMaterialForward(client, materialLot)` — batches that used the material lot, with their customers.

### `consignees`
`consignees(client, lotNumber)` — customers who received the lot, with total quantity and last ship date.

### `listBatches`
`listBatches(client): Promise<BatchListItem[]>` — newest first, with steps done / total and open deviations.
· OPS-REQ-009

### `registerOpsGates`
`registerOpsGates(gates)` — registers the mandatory check for `ops.batch.release`.

### Types
`BatchListItem`, `BatchStatus`, `BatchView`, `RouteStep` — see the source.
