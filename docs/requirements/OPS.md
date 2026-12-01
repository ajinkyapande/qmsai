# OPS — Production & Traceability: Requirements (part 1: batch records, release, traceability)

**Plugin:** OPS · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 7.5.1, 7.5.8, 7.5.9, 8.2.6; brief M-15 (BOM, process parameters with acceptance range per
step, operator and equipment checks, enforced sequence, out-of-range flag to QA, auto-compiled DHR, release, yield /
reconciliation) and M-17 (material lots, finished lots, consignee and dispatch, forward / backward trace for recall and
complaints); D1 rows 7.5.1, 7.5.8, 8.2.6 (identity of the releaser recorded; no release until complete) and §3.6; D2
(OPS consumes EQP / VAL / PEO status; lot status in the kernel).

**Open questions:** Q-026 labelling controls (later part) · Q-010 / Q-030 release (the QM's "non-applicable" 8.2.6 is not
tenable; the system enforces release) · UDI per regulation (later).

**Later:** labelling and label reconciliation, UDI, line clearance forms, training check at step entry (needs the
operator's procedure mapping), SAP goods-receipt materials.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| OPS-REQ-001 | An OPS admin sets the batch numbering and defines products with versioned routes: ordered steps with kind (operation, in-process check), parameters with unit and acceptance range, whether equipment must be named, and an optional validated-process reference. Audited | 7.5.1; brief M-15 | M |
| OPS-REQ-002 | A batch is opened for a product with a planned quantity on the product's current route version; its number is the lot number and it registers a product lot in quarantine | 7.5.1, 7.5.8; brief M-15 | M |
| OPS-REQ-003 | Steps are recorded in sequence, each e-signed by the operator with the parameter values and equipment used; before recording, the checks the app supplies (e.g. equipment usable, process validated) must pass, otherwise the step is refused with the reason | 7.5.1, 7.5.6, 7.6; brief M-15 | M |
| OPS-REQ-004 | A value outside its acceptance range is flagged as a deviation and QA is told; QA resolves a deviation with a decision and an NCR number | 7.5.1, 8.3; brief M-15 | M |
| OPS-REQ-005 | After the last step the batch is completed with quantities produced and rejected (reconciliation) | 7.5.1 (quantity manufactured / approved); brief M-15 | M |
| OPS-REQ-006 | QA (`ops.release`) releases or rejects the batch with an e-signature; release needs a completed batch, every deviation resolved and the lot free of holds, and sets the kernel lot status with the signature (identity of the releaser recorded) | 8.2.6, 7.5.8; D1 8.2.6 | M |
| OPS-REQ-007 | The device history record of a batch compiles route version, steps with values, operators, equipment, deviations, materials, quantities, release and dispatches | 7.5.1, 4.2.5; brief M-15 | M |
| OPS-REQ-008 | Material lots consumed are recorded per batch; dispatches (customer, quantity, date) are recorded only for usable lots; forward (material lot → batches → customers) and backward (batch → materials) traces and the consignees of a lot are available | 7.5.9, 8.3.3; brief M-17 | M |
| OPS-REQ-009 | Batch register with status, my production tasks, tenant isolation | 7.5.1, 4.2.5 | M |
