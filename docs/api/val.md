# `@qms/val` API reference (Validation — part 1: validated processes and software)

Exported from `packages/plugins/val/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/VAL.md](../requirements/VAL.md). A test fails if an export is missing from this page.

Which processes are special processes (Q-012) and which software is in scope (Q-014) is data the tenant registers.

### `valManifest`
Validated manifest: id `val`; permissions `val.admin`, `val.manage`, `val.execute`, `val.approve`; workflow
`val.item`; publishes `val.item.status_changed`; gate `val.item.approve`.

### `VAL_ITEM_WORKFLOW`
not_validated → validated (QA signs "Validation approved", gated) ↔ revalidation_required (reason) → retired (reason).
· VAL-REQ-007

### `REQUIRED_STAGES`
Stages that must pass per kind: processes, sterile barrier and sterilization `iq`, `oq`, `pq`; software
`risk_assessment`, `software_test`. · VAL-REQ-004

### `installVal`
`installVal(client, { scheme, reminderDays[] })` — needs `val.admin`. · VAL-REQ-001

### `registerItem`
`registerItem(client, ItemFields)` → `{ itemId, number }` — needs `val.manage`. Fields: kind (`special_process` |
`sterile_barrier` | `sterilization` | `software`), name, description, ownerUserId, equipment[], parameters[{ name,
range }], intervalMonths?; software also softwareVersion, supplier?, intendedUse (`qms` | `production` |
`measurement`), riskClass. · VAL-REQ-002

### `getItem`
`getItem(client, itemId): Promise<ItemView>` — with all stage records (newest cycle first) and `missingStages` of the
current cycle (latest record per stage counts).

### `recordStage`
`recordStage(client, { gates, verifier }, { itemId, stage, protocolRef, reportRef, performedOn, passed, summary, credentials })`
— needs `val.execute`; only stages of the item's kind; not while validated or retired; signed; append-only. · VAL-REQ-003

### `approveValidation`
`approveValidation(client, { gates, verifier }, { itemId, credentials })` — `val.approve`; gated on passing required
stages; returns `{ ok, revalidationDue }` (from the interval, with reminders to the owner). · VAL-REQ-004

### `triggerRevalidation`
`triggerRevalidation(client, { gates, verifier }, { itemId, reason })` — `val.execute`; validated items; starts a new
cycle. · VAL-REQ-005

### `changeSoftwareVersion`
`changeSoftwareVersion(client, { gates, verifier }, { itemId, version, reason })` — `val.execute`; software only;
audited; a validated item gets revalidation triggered. Returns `{ revalidationTriggered }`. · VAL-REQ-005

### `retireItem`
`retireItem(client, { gates, verifier }, { itemId, reason })` — `val.manage`; cancels reminders.

### `validationStatus`
`validationStatus(client, { itemId, on? }): Promise<ValidationState>` — `validated`, `revalidation_due`,
`revalidation_required`, `not_validated` or `retired` on a date. · VAL-REQ-006

### `listItems`
`listItems(client, { kind? }): Promise<ItemListItem[]>` — with `flag` validated / due_soon / overdue /
revalidation_required / not_validated / retired.

### `itemHistory`
`itemHistory(client, itemId)` — audit events of the item and its workflow. · VAL-REQ-008

### `registerValGates`
`registerValGates(gates)` — registers the mandatory check for `val.item.approve`.

### Types
`ItemFields`, `ItemKind`, `ItemListItem`, `ItemStatus`, `ItemView`, `SignedResult`, `Stage`, `ValidationState` — see
the source.
