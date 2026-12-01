# `@qms/sup` API reference (Suppliers, Purchasing Quality & Outsourcing — part 1)

Exported from `packages/plugins/sup/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/SUP.md](../requirements/SUP.md). A test fails if an export is missing from this page.

SAP stays the system of record for the vendor master; SUP holds the quality view and links a supplier to SAP by its
Business Partner code. Open questions (Q-004, Q-005, Q-013, Q-037) are tenant settings without defaults.

## Setup

### `supManifest`
The validated manifest: id `sup`, permissions `sup.admin`, `sup.supplier.manage`, `sup.supplier.approve`,
`sup.evaluate`; workflow `sup.approval`; publishes `sup.supplier.status_changed`; provides and consumes the gate
`sup.approval.approve`.

### `SUP_APPROVAL_WORKFLOW`
pending → approved; approved → conditional; approved/conditional → suspended → approved (release); pending/
conditional/suspended → disqualified; approved/conditional/suspended → discontinued. All signed, all but approve need a
reason, approve and release run the gate. · SUP-REQ-003

### `installSup`
`installSup(client)` — needs `sup.admin`. Publishes the workflow and enables the plugin.

### `defineSupplierClass`
`defineSupplierClass(client, { code, name, agreementRequired, evaluationIntervalMonths | null, agreementReviewMonths | null })`
— needs `sup.admin`. Upsert, audited. · SUP-REQ-001

### `defineScope`
`defineScope(client, { key, name, outsourced })` — needs `sup.admin`. An item category or outsourced process. · SUP-REQ-001

### `defineCriterion`
`defineCriterion(client, { key, name, weight })` — needs `sup.admin`. Evaluation criterion with a positive weight. · SUP-REQ-006

### `configureEvaluation`
`configureEvaluation(client, { acceptableMin | null, conditionalMin | null })` — needs `sup.admin`. Optional outcome
thresholds in percent (both or neither). · SUP-REQ-006

## Suppliers and approvals

### `registerSupplier`
`registerSupplier(client, { name, erpCode?, contact?, classCode?, classRationale? }): Promise<string>` — needs
`sup.supplier.manage`. SAP code unique; a class needs a rationale. Audited. · SUP-REQ-002

### `updateSupplier`
`updateSupplier(client, { supplierId, ...fields })` — needs `sup.supplier.manage`. Audited before/after. · SUP-REQ-002

### `requestApproval`
`requestApproval(client, { supplierId, scopeKey }): Promise<string>` — needs `sup.supplier.manage`. Opens the approval
for one scope in status pending and starts its workflow. · SUP-REQ-003

### `actOnApproval`
`actOnApproval(client, { gates, verifier }, { approvalId, action, reason?, signature })` —
`action`: approve | condition | suspend | release | disqualify | discontinue. Returns `{ ok: true, status }` or the
workflow refusal. Publishes `sup.supplier.status_changed`; a first approval schedules the first evaluation when the
class has an interval. · SUP-REQ-003, 004, 008

### `getSupplier`
`getSupplier(client, supplierId): Promise<SupplierView>` — details, class and approvals per scope.

### `listSuppliers`
`listSuppliers(client)` — all suppliers by name.

### `supplierHistory`
`supplierHistory(client, supplierId)` — audit events of the supplier, its approvals and workflows, agreements and
evaluations, oldest first. · SUP-REQ-008

## Quality agreements (SUP-REQ-005)

### `draftAgreement`
`draftAgreement(client, { supplierId, title, reference, scopeKeys[] }): Promise<string>` — needs `sup.supplier.manage`.

### `makeAgreementEffective`
`makeAgreementEffective(client, verifier, { agreementId, effectiveDate, credentials })` — needs `sup.supplier.approve`;
drafts only; signed. Returns `{ ok: true, reviewDue }` (from the class's review interval, with a due item) or a
signature refusal.

### `reviewAgreement`
`reviewAgreement(client, verifier, { agreementId, note, credentials })` — signed review of an effective agreement;
closes the open review item and schedules the next one.

### `terminateAgreement`
`terminateAgreement(client, verifier, { agreementId, reason, credentials })` — signed; the agreement is then locked.

### `listAgreements`
`listAgreements(client, supplierId): Promise<AgreementView[]>` — newest first.

## Evaluations (SUP-REQ-006)

### `evaluateSupplier`
`evaluateSupplier(client, verifier, { supplierId, period, scores: { criterionKey: 0..100 }, outcome?, comments?, credentials })`
— needs `sup.evaluate`. Every criterion scored; weighted total; outcome from the thresholds or, without them, the
given `outcome`. Signed, append-only; schedules the next evaluation after the class's interval.

### `listEvaluations`
`listEvaluations(client, supplierId): Promise<EvaluationView[]>` — newest first.

## Approved Vendor List (SUP-REQ-007)

### `approvedVendorList`
`approvedVendorList(client): Promise<AvlRow[]>` — every supplier × scope with status, class, approval date, agreement
status and review due, last evaluation and next evaluation due.

### `approvalFor`
`approvalFor(client, { supplierId? | erpCode?, scopeKey })` — the approval status, or `null` when not listed.

### `registerSupGates`
`registerSupGates(gates)` — registers the mandatory check `sup.class_and_agreement` for gate `sup.approval.approve`.

### Types
`ApprovalAction`, `ApprovalActionResult`, `ApprovalStatus`, `SupplierFields`, `SupplierView`, `AgreementView`,
`SignedResult`, `EvaluationView`, `Outcome`, `AvlRow` — see the source.
