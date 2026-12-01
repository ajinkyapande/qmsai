# SUP — Suppliers, Purchasing Quality & Outsourcing: Requirements (part 1)

**Plugin:** SUP · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 4.1.5, 7.4.1–7.4.3; brief M-14; D1 gap analysis rows 4.1.5, 7.4.1–7.4.3; D1B §5 (SUP
specification from RGI's SCM SOPs); D2 (SUP owns the quality view; SAP stays system of record for vendor master,
PO and GRN).

**Open questions (values are tenant settings without defaults until answered):** Q-004 supplier classes and their
controls · Q-005 / Q-041 / Q-042 evaluation criteria, weights and thresholds · Q-013 outsourced processes and their
agreements · Q-037 who approves a supplier · Q-046 write-back to SAP (none in part 1) · Q-049 agreement templates.

**Later parts:** incoming inspection from SAP goods receipts and lot quarantine (needs the SAP adapter and kernel lot
status), SCAR, PO approved-vendor monitor, supplier change notifications, `SupplierStatusProvider` port (when OPS/QEV
consume it).

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| SUP-REQ-001 | An SUP admin defines supplier classes (e.g. A/B/C) with their controls: agreement required (yes/no), evaluation interval and agreement review interval in months (both optional); and approval scopes (item categories or outsourced processes, marked as outsourced per 4.1.5). Audited | 7.4.1, 4.1.5; D1B §5.3; Q-004 | M |
| SUP-REQ-002 | Purchase/SCM (`sup.supplier.manage`) registers suppliers in the QMS: name, SAP Business Partner code (optional, unique; SAP stays the vendor master), contact, class with a written rationale. Changes are audited | 7.4.1; D1B §5.4 | M |
| SUP-REQ-003 | Approval is per supplier and scope and runs on a versioned workflow: pending → approved; approved ↔ conditional; approved/conditional → suspended → approved (release); → disqualified or discontinued (final). Every transition is e-signed by a holder of `sup.supplier.approve` (role per tenant, Q-037) and all but approval need a reason | 7.4.1; D1B §5.2; CLAUDE.md rule 5 | M |
| SUP-REQ-004 | Approval is blocked until the supplier has a class, and, when its class requires an agreement, an effective quality agreement covering that scope | 4.1.5, 7.4.1; D1B §5.6 | M |
| SUP-REQ-005 | Quality agreements per supplier: title, reference (e.g. the signed document number), covered scopes, effective date; made effective and terminated (with reason) by an e-signature; review due date from the class's review interval, with a reminder | 4.1.5, 7.4.2; D1B §5.3 | M |
| SUP-REQ-006 | Supplier evaluations: tenant-defined criteria with weights (Q-005), a score per criterion (0–100), weighted total, outcome (acceptable / conditional / unacceptable — derived from optional tenant thresholds, otherwise chosen by the evaluator), comments; e-signed by `sup.evaluate`, append-only. The next evaluation is due after the class's interval, with a reminder | 7.4.1; brief M-14; D1B §5.3 | M |
| SUP-REQ-007 | Approved Vendor List: every supplier × scope with status, class, approval date, agreement status and review due, last evaluation and next evaluation due; `approvalFor(supplier, scope)` answers whether a supplier is approved for a scope | 7.4.1; brief M-14 (AVL with re-evaluation dates) | M |
| SUP-REQ-008 | Every SUP table is tenant-isolated; status changes publish `sup.supplier.status_changed`; supplier history (audit trail) per supplier | 4.2.5; CLAUDE.md; D1B §5.5 | M |
