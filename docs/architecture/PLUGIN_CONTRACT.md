# PLUGIN CONTRACT

**Deliverable 3, part 2 of 2.** Companion: [ARCHITECTURE.md](ARCHITECTURE.md).
**Status:** Draft for review, 2026-11-30. Not approved.
Code snippets below are **specification** (shape of the contract), not implementation.

---

## 1. Rules

| # | Rule | How it is enforced |
|---|---|---|
| 1 | The kernel never imports from a plugin. A plugin never imports from another plugin | Turborepo package boundaries + ESLint `no-restricted-imports` / dependency-cruiser rule in CI: `packages/plugins/<a>` may import only `packages/kernel` (public API entry) and its own files |
| 2 | Plugins communicate only through **events**, **ports**, and **gates** (all defined in the kernel) | Rule 1 makes anything else impossible; contract tests (§7) |
| 3 | Every plugin ships `plugin.manifest.ts`, validated by the kernel's Zod schema at build time and at boot | Build fails on an invalid manifest; boot refuses to register it |
| 4 | Every regulated state change goes through `kernel.workflow` / `kernel.records` (audit + e-signature + outbox in one transaction) | Regulated tables have a trigger that rejects writes without the kernel's transaction marker; review checklist |
| 5 | A plugin owns its Postgres schema (`doc`, `peo`, …). No foreign keys into another plugin's schema; cross-plugin links are typed references | Migration lint |
| 6 | Disabling or retiring a plugin never deletes records | Lifecycle (§3); retention engine is kernel |
| 7 | Plugin code contains nothing tenant-specific | Review rule; tenant behaviour only via settings, workflows, forms |

## 2. Manifest schema (`plugin.manifest.ts`)

```ts
// Specification of the kernel's manifest schema (Zod). Illustrative only.
export const PluginManifest = z.object({
  id: z.string().regex(/^[a-z]{2,8}$/),            // "doc", "peo", "sup"
  name: z.string(),
  version: semver,                                 // plugin version, e.g. "1.4.0"
  kernelApi: semverRange,                          // kernel public API it was built for, e.g. "^1.0.0"
  dependsOn: z.array(z.object({ plugin: z.string(), range: semverRange })),        // hard: refuse enable without it
  optionalDependsOn: z.array(z.object({ plugin: z.string(), range: semverRange })), // features degrade gracefully
  isoClauses: z.array(isoClause),                  // e.g. ["4.2.4", "4.2.5"]; feeds the RTM
  permissions: z.array(z.object({ key: permKey, description: z.string() })),        // "doc.revision.approve"
  recordTypes: z.array(z.object({
    key: z.string(),                               // "doc.revision"
    regulated: z.boolean(),                        // true → audit + immutability rules apply
    retentionClass: z.string(),                    // default class key; tenant sets the period
    numbering: z.string().optional(),              // default numbering scheme key
  })),
  workflows: z.array(z.object({ key: z.string(), defaultDefinition: workflowDefinitionRef })),
  events: z.object({
    publishes: z.array(z.object({ type: eventType, version: z.number().int(), schema: zodRef })),
    subscribes: z.array(z.object({ type: eventType, versions: z.array(z.number().int()), handler: handlerRef })),
  }),
  ports: z.object({
    provides: z.array(z.object({ port: portName, version: semver, implementation: implRef })),
    consumes: z.array(z.object({ port: portName, range: semverRange, required: z.boolean() })),
  }),
  gates: z.object({
    provides: z.array(z.object({ gate: gateName, check: checkRef, description: z.string() })),
    consumes: z.array(z.object({ gate: gateName, at: z.string() })),   // "at" = transition or use-case
  }),
  settings: zodRef,                                // per-tenant settings schema with defaults
  featureFlags: z.array(z.object({ key: z.string(), default: z.boolean() })),
  menu: z.array(z.object({ key: z.string(), label: z.string(), path: z.string(), permission: permKey })),
  dashboardWidgets: z.array(z.object({ key: z.string(), title: z.string(), permission: permKey, dataRef: z.string() })),
  migrations: z.string(),                          // path to SQL migrations folder of this plugin
});
```

### Example (abridged): PEO

| Field | Value |
|---|---|
| id / version | `peo` / `1.0.0` |
| dependsOn | none (PEO works with manual training topics) |
| optionalDependsOn | `doc ^1.0.0` (auto-assignment from document revisions) |
| isoClauses | 6.2, 6.4.1(b), 5.3(d) |
| recordTypes | `peo.assignment` (regulated), `peo.assessment_attempt` (regulated, retention class `training`), `peo.competence_matrix` |
| events.subscribes | `doc.revision.effective v1` → create assignments; `kernel.user.role_changed v1` → recompute needs |
| events.publishes | `peo.training.completed v1`, `peo.training.overdue v1` |
| ports.provides | `TrainingStatusProvider 1.0.0` |
| gates.provides | `peo.user_trained_on(docId, revision)`, used by `doc.revision.make_effective` and `batch.start` |
| settings | pass mark (no default until Q-001), retake limit, trainer roles, "effective only after training" mode (Q-040) |

## 3. Lifecycle on serverless

```mermaid
stateDiagram-v2
  [*] --> Deployed: code merged + released (migrations applied, expand-only)
  Deployed --> Enabled: tenant entitlement + tenant admin enables (audited)
  Enabled --> Disabled: tenant admin / entitlement ends (audited)
  Disabled --> Enabled
  Enabled --> Upgraded: new release (expand → backfill → contract)
  Upgraded --> Enabled
  Disabled --> Retired: plugin withdrawn from product
  Retired --> [*]: only after every tenant's records passed retention
```

| Stage | What it means | Data |
|---|---|---|
| Add | New plugin package → build → deployment. "Install" = deployment, no runtime download (CLAUDE.md) | Migrations create its schema (empty) |
| Enable (per tenant) | DB flag in `plugin_enablement`; seeds its default workflows/forms/settings into the tenant from the tenant template; registers gate providers, port implementations, subscriptions for that tenant | Seed rows audited |
| Disable | Menus, write use-cases, subscriptions and gate providers stop for that tenant. **Records remain readable** through a generic read-only record viewer + export. Gates that depended on it fall back to the tenant's "provider absent" mode (§6) | Nothing deleted |
| Upgrade | Semver. Minor/patch: additive. Major: needs a migration plan and customer change notification (ARCHITECTURE §13.2) | Expand/contract migrations; backfills as idempotent workflows |
| Retire | Code kept in a read-only mode until no tenant has records within retention; the export format of its records is documented | Retention engine decides |

## 4. Events

| Aspect | Rule |
|---|---|
| Name | `<plugin>.<entity>.<past-tense verb>`, e.g. `doc.revision.effective`, `sup.lot.released`; kernel events use `kernel.` |
| Envelope | `{ id: uuid, tenantId, type, version, occurredAt, actor: { userId, onBehalfOf? }, correlationId, causationId, payload }` |
| Payload | IDs + the minimum facts needed to react (no full record copies; consumers read through ports if they need more) |
| Write | Inserted into `kernel.outbox` in the same transaction as the state change (ADR-0003) |
| Delivery | At-least-once. A dispatcher (triggered right after commit and by a Cron safety net) runs each subscriber as a workflow step; per-subscriber delivery state; retries with backoff; dead-letter after N attempts with an alert |
| Idempotency | Each subscriber records processed event ids (`kernel.inbox(subscriber, event_id)`); handlers must be safe to repeat |
| Ordering | Guaranteed per record (`record_id` partition) only; consumers must not assume global order |
| Versioning | `version` integer per type. Additive changes keep the version; breaking changes publish `vN+1` alongside `vN` for the deprecation window |
| Tenant | Every event carries `tenantId`; subscribers run inside `withTenant(tenantId)` |

### Initial event catalogue

| Event | Publisher | Subscribers (planned) |
|---|---|---|
| `doc.revision.effective` | DOC | PEO (assign training), SUP (agreement template changed → review flag) |
| `doc.revision.superseded` | DOC | PEO (close open assignments on old revision) |
| `doc.periodic_review.due` | DOC | kernel notifications |
| `kernel.user.role_changed` | Kernel | PEO |
| `peo.training.completed` / `.overdue` | PEO | DOC (effective gate cache), MGT (KPIs) |
| `kernel.erp.receipt_received` | Kernel (ERP adapter) | SUP (create inspection) |
| `sup.receipt.created` / `sup.lot.released` / `sup.lot.rejected` | SUP | QEV (open NC on reject), MGT (supplier KPIs) |
| `sup.supplier.status_changed` | SUP | MGT, OPS |
| `sup.agreement.due` | SUP | kernel notifications |
| `qev.nc.opened` / `.closed`, `qev.capa.closed` | QEV | SUP (SCAR link), CUS, MGT |
| `cus.complaint.received`, `cus.notice.issued` | CUS | QEV (CAPA trigger), MGT |
| `eqp.equipment.out_of_tolerance` | EQP | QEV (impact assessment), OPS |
| `val.process.status_changed` | VAL | OPS |
| `ops.lot.released` | OPS | CUS (traceability), MGT |
| `ddv.change.approved` | DDV | MGT (change control link), DOC |

## 5. Ports

A port is a TypeScript interface defined in the kernel. A plugin registers an implementation; consumers call it through the kernel registry, never through the provider's package.

| Port | Provider | Consumers | Shape (summary) | If no provider enabled |
|---|---|---|---|---|
| `ControlledTemplateProvider` | DOC | all plugins using forms | `getEffectiveTemplate(formNumber)` → schema + version | Kernel uses plugin-bundled default templates marked "uncontrolled"; record shows the marking |
| `TrainingStatusProvider` | PEO | DOC, OPS, SUP | `isTrained(userId, docId, revision)`, `trainingGaps(userId)` | Returns `unknown`; the gate's absent-mode decides |
| `SupplierStatusProvider` | SUP | OPS, QEV | `approvalFor(partyId, scope)` | `unknown` |
| `EquipmentStatusProvider` | EQP | OPS, QEV | `status(equipmentId, at)` (calibrated / maintenance due / out of service) | `unknown` |
| `ValidationStatusProvider` | VAL | OPS | `processStatus(processId)` (validated / revalidation due / not validated) | `unknown` |
| `TraceabilityProvider` | OPS | CUS, QEV | `forward(lotId)`, `backward(lotId)`, `consignees(lotId)` | CUS uses manual distribution lists |
| `RiskFileProvider` | DDV | CUS, QEV, MGT | `risksFor(productFamilyId)`, `recordFeedback(…)` | Feedback is stored for later linkage |
| `ErpPartnerSource`, `ErpItemSource`, `ErpPurchaseSource`, `ErpReceiptSource` | SAP adapter (not a plugin) | SUP, OPS | ARCHITECTURE §10.1 | Manual entry of ERP codes |
| `ErpQualityWriteback` (optional) | SAP adapter | SUP | `setPartnerHold`, `moveToQuarantine` | Disabled until Q-046 |
| `Notifier`, `FileStore`, `PdfRenderer` | Kernel infrastructure | all | — | — |

## 6. Gate registry (interlocks)

```ts
// Specification. Illustrative only.
gates.register(name, { provider: pluginId, check: (ctx) => Promise<GateResult> });
const result = await gates.check("batch.start", { tenantId, lotId, operatorIds, equipmentIds, processId });
// GateResult = { outcome: "pass" | "fail" | "not_evaluated", checks: [{ provider, outcome, reason, evidenceRef }] }
```

| Rule | Detail |
|---|---|
| Composition | A gate is the AND of all registered checks for the tenant. Every evaluation (pass or fail) is stored with its evidence and linked to the record's audit event |
| Provider absent | Per tenant and per check, setting `absentMode` ∈ `enforce` (block: "cannot verify"), `record_only` (allow, record "not evaluated"), `off`. Default `record_only`, except checks marked `mandatory` by a plugin |
| Kernel-owned checks | Lot quality status (`material.use`) and SoD are always evaluated (kernel data) |
| Override | Only if the tenant enables overrides for that gate (**Q-057**): a user with `quality.override` permission signs (meaning "QA override"), chooses a reason code from a tenant list, enters a justification; the override is a regulated record, audit-logged, reported in management review. Overrides can never bypass `mandatory` checks such as auditor independence |
| Performance | Checks must answer from local data (no ERP calls); target < 300 ms per gate |

### Gate catalogue (from D2 §4)

| Gate | Checked at | Checks registered by |
|---|---|---|
| `doc.revision.make_effective` | DOC transition Approved → Effective | PEO `user_trained_on` (mode per Q-040) |
| `supplier.approve` | SUP transition → Approved | SUP agreement effective (if required by class); PEO (optional) |
| `material.use` | OPS issue of material | Kernel lot status |
| `batch.start` | OPS batch start | PEO, EQP, VAL, kernel lot status |
| `lot.release` | OPS / SUP release | QEV no open NC/deviation; OPS DHR complete + labels reconciled |
| `audit.assign_auditor` | QEV audit planning | Kernel SoD (`mandatory`) |
| `notice.issue` | CUS advisory notice | Kernel only (must work at any time) |

## 7. Compatibility and versioning

| Contract | Versioning | Breaking change process |
|---|---|---|
| Plugin | Semver in manifest | Major bump; release notes; customer change notification; migration plan |
| Kernel public API | Semver (`kernelApi` range in manifests) | Deprecate one release before removal |
| Event types | Integer version per type | Publish old and new in parallel for ≥ 1 release |
| Ports | Semver per port | New major port version registered alongside the old one |
| Workflow definitions | Integer version per tenant | Running records stay pinned |
| Settings schemas | Semver; migrations for stored settings | Defaults for new keys; never silently drop a key |

**Contract tests in CI:**
- Every published event validates against its schema.
- Every subscriber passes a replay test (same event twice gives the same result).
- Every port implementation passes the port's shared test suite.
- Every gate check returns a structured result for "absent", "pass" and "fail" cases.
- The dependency rule test fails on any cross-plugin import.
