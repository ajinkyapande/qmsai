# Deliverable 2 — Module Consolidation (Kernel + 10 plugins)

**Inputs:** brief modules M-01..M-26, [Gap analysis](../analysis/01-gap-analysis.md) (D1), [SOP analysis](../analysis/01B-sop-analysis.md) (D1B), CLAUDE.md (MVP, architecture and multi-tenancy rules).
**Status:** Draft for review, 2026-11-29. Not approved.
**Result:** one kernel + **10 plugins** (DOC, PEO, MGT, SUP, QEV, CUS, EQP, VAL, OPS, DDV). The SAP connector is an *adapter* behind a kernel port, not a plugin.

## 1. Changes to the starting hypothesis

| # | Change | Why |
|---|---|---|
| 1 | **ANA removed.** Data analysis (M-25) goes into MGT; process/product monitoring and SPC (M-23) go into OPS; dashboards go into the kernel reporting service | 8.4 analysis exists to feed management review (5.6.2, 8.5.1), so it sits with MGT. SPC is optional (D1 §4) and runs on production data owned by OPS. A separate plugin would own no records of its own |
| 2 | **Order/contract review (M-12) moves from OPS to CUS** | 7.2 is a customer process. It shares the customer master, communication and registration-validity data with complaints and advisory notices |
| 3 | **M-16 becomes VAL** (validated processes + software validation register), no in-house sterilization module | D1 C-1/§3.2/§3.5. EtO is outsourced; RGI's own special processes are sealing, printing, lamination etc. 4.1.6/7.5.6/7.6 software validation had no home |
| 4 | **Lot / product quality status lives in kernel master data**, changed only through a kernel status service | D1 §3.6: incoming (SUP), NC hold (QEV), release (OPS), returns (CUS) all change lot status. If one plugin owned it, the others would need to import it (forbidden) or a plugin chain would be required. The kernel owns the *state*; plugins own the *decisions* and records |
| 5 | **Form engine is kernel; form-template control is DOC** | D1B §4.2: every plugin captures records on controlled forms. The kernel renders and stores form records from a schema; DOC approves and versions the template, exposed through the `ControlledTemplateProvider` port |
| 6 | **Medical device file index (4.2.3) goes into DOC**, not DDV | 4.2.3 applies even if 7.3 is excluded (Q-009). It is an index of documents and records per device family, which is DOC's job |
| 7 | **Change control (QA-003, 4.1.4, 5.4.2) sits in MGT**; design changes are a DDV subtype linked to an MGT change record by event | One change-control process covers artwork, process, test method, equipment location and facility (QM p46) |
| 8 | **New capabilities from D1/D1B are placed explicitly** (table §3) | Quality agreements, outsourced-process register, risk file, labelling & reconciliation, advisory notice/recall, PMS, returned goods, external-origin documents, retention rules, SoD rules |
| 9 | **SAP connector is an adapter, not a plugin** | It owns no QMS records, workflows or gates. It implements kernel ports (`ErpPartnerSource`, `ErpPurchaseSource`, `ErpReceiptSource`, `ErpItemSource`), so it can be replaced (SAP B1 → other ERP) without touching plugins |

## 2. Kernel and plugins

```mermaid
flowchart TB
  subgraph K[KERNEL]
    k1[Auth / tenancy / RBAC + SoD rules]
    k2[Audit trail + e-signature]
    k3[Workflow engine<br/>state machines as data]
    k4[Event bus · Gate registry · Plugin registry]
    k5[Notifications + scheduler]
    k6[Numbering · File store · Form engine]
    k7[Record store + retention + export]
    k8[Master data: org, users, products/families,<br/>parties, items, lots + quality status, sites/areas]
    k9[Reporting / dashboards]
    k10[Ports: ERP adapter, TrainingStatus, EquipmentStatus,<br/>ValidationStatus, SupplierStatus, Traceability,<br/>ControlledTemplate, RiskFile]
  end
  DOC & PEO --> K
  MGT & SUP & QEV & CUS --> K
  EQP & VAL & OPS & DDV --> K
  SAP[(SAP adapter)] -. implements ERP ports .-> K
```

Plugins never call each other. They talk through events (e.g. `doc.revision.effective` → PEO), ports implemented by one plugin and consumed by another through the kernel (e.g. `TrainingStatusProvider`), and gates (e.g. `batch.start` checked by OPS, answered by PEO/EQP/VAL/kernel lot status).

### 2.1 KERNEL

| Item | Content |
|---|---|
| Purpose | Everything regulated records need regardless of module: identity, tenancy, permissions, audit, e-signature, workflows, numbering, files, forms, retention, events, gates, master data, reporting, export |
| ISO | 4.2.4 (identification, legibility, prevention of loss), 4.2.5 (records control, retention, integrity, health-data protection), 5.5.1 (authority, independence through SoD rules), 6.2(e) (record storage only), 4.1.6 (validation evidence for the platform itself, supplied by the vendor) |
| Master data | Org (departments, roles, users), product/device families, parties (customers, suppliers, outsourced providers: identity only), items, **lots with quality status** (quarantine / released / rejected / on hold / returned / under concession), sites/areas |
| Out of scope | Any domain workflow (document approval, supplier approval, CAPA…), any regulatory content, ERP functions |
| Priority | **MVP** |

### 2.2 Plugins

| Plugin | Purpose | Brief modules | ISO clauses | Explicitly OUT of scope | Priority |
|---|---|---|---|---|---|
| **DOC** Document & Records Control | Controlled documents (SOP, WI, form templates, specs, quality manual) as structured data; review/approval; periodic review; distribution & acknowledgement; obsolete control; external-origin documents; applicability/exclusion register; medical device file index; record-retention rule administration | M-01, M-02 (admin UI), M-03 (manual, process map, device file index) | 4.2.1–4.2.4, 4.2.5 (rules), 4.1.1/4.2.2 (scope, exclusions, roles) | Record *storage* (kernel); training (PEO); change control beyond document revision (MGT) | **MVP** |
| **PEO** Training & Competence | Competence matrix per role; training needs auto-assigned from DOC revisions and role changes; assessments (question banks, hidden keys, pass mark); effectiveness evaluation; records/certificates; awareness acknowledgements; `TrainingStatusProvider` | M-08 | 6.2, 6.4.1(b) (temporary staff), 5.3(d) (policy understood, via acknowledgement) | HR administration (payroll, appraisal per HR-004) | **MVP** |
| **MGT** Management System | Quality policy & objectives + KPIs; QMS planning; **change control** (process, product, artwork, facility, test method); responsibility/RACI documentation, MR designation, internal communication log; **management review** (inputs a–l compiled, outputs a–d, actions); **data analysis** reports (8.4) | M-04, M-05, M-06 (documentation part), M-07, M-25 | 4.1.3, 4.1.4, 5.1–5.6, 6.1, 8.1, 8.4, 8.5.1 | RBAC enforcement (kernel); CAPA (QEV); SPC on production data (OPS) | Phase 2 |
| **SUP** Suppliers, Purchasing Quality & Outsourcing | Supplier lifecycle (D1B §5.2) approved per scope; outsourced-process register; **quality agreements** lifecycle; supplier change notifications; incoming verification from ERP receipts (quarantine → release/reject); supplier evaluation & scorecards; SCAR; `SupplierStatusProvider`; approved-vendor PO monitor (detective) | M-14 + 4.1.5 | 4.1.5, 7.4.1–7.4.3, 7.5.8 (receipt status), 8.4(d) | PR/PO/GRPO/landed cost/payments (SAP); price comparison; item master creation | Phase 2 |
| **QEV** Quality Events | Nonconformance (incl. incoming, in-process, post-delivery) with disposition (rework / reject / return / concession with justification); deviations; **CAPA** (CA/PA, RCA, effectiveness); **internal audit** programme with auditor independence | M-22, M-24, M-26 | 8.2.4, 8.2.5 (correction when results not achieved), 8.3.1–8.3.4, 8.5.2, 8.5.3 | Complaint intake (CUS); supplier evaluation (SUP); advisory notices (CUS) | Phase 2 |
| **CUS** Customer & Post-market | Order/contract review & customer communication; feedback; complaints (with "justify if not investigated"); regulatory reporting with **configurable** timelines; **advisory notice / recall** (usable at any time); **post-market surveillance**; **returned product** intake | M-12, M-20, M-21 + new | 5.2, 7.2.1–7.2.3, 8.2.1–8.2.3, 8.3.3 (advisory notices), 8.5.1 (PMS input), 7.5.8 (returns) | Sales/CRM, invoicing (ERP); regulatory content and deadlines (tenant config by RA) | Phase 2 |
| **EQP** Equipment, Calibration & Environment | Equipment register, maintenance plans & logs, breakdowns; calibration of M&M equipment (incl. outsourced calibration certificates) with **validity-of-previous-results** assessment; cleanroom/environment monitoring (manual rounds first, sensor import optional); `EquipmentStatusProvider` | M-09, M-10, M-19 | 6.3, 6.4.1, 6.4.2, 7.5.2, 7.6 | Equipment *qualification and validation* (VAL); real-time sensor streaming (optional, deliverable 3) | Phase 3 |
| **VAL** Process & Software Validation | Register of validated processes (special processes, sterile barrier sealing, outsourced sterilization validation evidence) and **QMS/production/measurement software**; protocols/reports; revalidation triggers & schedule; `ValidationStatusProvider` | M-16 (reshaped) + 4.1.6 | 4.1.6, 7.5.6, 7.5.7, 7.6 (software part), 6.3(b) qualification | In-house sterilization cycle control; validation of the QMS platform itself (vendor package, deliverable 5) | Phase 3 |
| **OPS** Production, Labelling & Traceability | Electronic DHR / job cards from approved master records; line clearance; **label issuance, verification & reconciliation**; in-process checks + SPC; release with releaser identity; sterilization batch records **received** from the outsourced sterilizer; traceability tree; UDI (if required); preservation, shelf life, storage; customer property | M-15, M-17, M-18, M-23 | 7.1 (records needed), 7.5.1, 7.5.2, 7.5.5, 7.5.8, 7.5.9, 7.5.10, 7.5.11, 8.2.6 | Planning / MRP / inventory valuation (ERP); installation & servicing (N/A per QM, tenant-configurable) | Phase 3 |
| **DDV** Design, Risk & Realization | Product realization plans; **risk management file** (structure from tenant SOP); design projects with stage gates, inputs/outputs/V&V traceability, transfer, design changes, DHF; `RiskFileProvider` | M-11, M-13 | 7.1, 7.3.1–7.3.10, 8.2.1 (risk input from feedback) | Clinical-evaluation content; ISO 14971 method (tenant SOP decides). **D&D sub-feature disabled if 7.3 is excluded** (Q-009), risk file stays | Phase 3 |

## 3. Coverage

### 3.1 Brief modules → plugin

| Module | Plugin | | Module | Plugin |
|---|---|---|---|---|
| M-01 Document control | DOC | | M-14 Purchasing & supplier | SUP |
| M-02 Records & retention | Kernel (store, retention engine) + DOC (rules UI) | | M-15 Production / DHR | OPS |
| M-03 QMS master data / MDF | DOC (manual, scope, MDF index) + Kernel (product master) | | M-16 Sterile & process validation | VAL (reshaped) |
| M-04 Policy & objectives | MGT | | M-17 Identification, traceability, UDI | OPS (+ kernel lot status) |
| M-05 QMS planning & change | MGT | | M-18 Customer property & preservation | OPS |
| M-06 Roles & communication | Kernel (RBAC, org) + MGT (RACI doc, MR, comm. log) | | M-19 M&M equipment | EQP |
| M-07 Management review | MGT | | M-20 Feedback & complaints | CUS |
| M-08 Training | PEO | | M-21 Regulatory reporting | CUS |
| M-09 Infrastructure & maintenance | EQP | | M-22 Internal audit | QEV |
| M-10 Work environment | EQP | | M-23 Process/product monitoring, SPC | OPS |
| M-11 Realization planning / risk link | DDV | | M-24 Nonconforming product | QEV |
| M-12 Order / contract review | CUS | | M-25 Analysis of data | MGT |
| M-13 Design & development / DHF | DDV | | M-26 CAPA | QEV |

### 3.2 Gaps found in D1 / D1B → where they land

| Capability (source) | Plugin |
|---|---|
| Written quality agreements, outsourced-process register (D1 §3.1) | SUP |
| Software validation register (D1 §3.2) | VAL |
| Risk management file (D1 §3.3) | DDV (risk part can be enabled without D&D) |
| Labelling control & label reconciliation (D1 §3.4) | OPS |
| Special-process & sterile-barrier validation (D1 §3.5) | VAL (status consumed by OPS gate) |
| Single product-status model (D1 §3.6) | Kernel (lot status) |
| Concession with justification & approver (D1 §3.6) | QEV |
| Returned product (D1 §3.6) | CUS (intake) → kernel status `returned` → QEV disposition |
| Advisory notice / recall (D1 §3.7) | CUS (uses OPS `TraceabilityProvider`; works without OPS from manual distribution lists) |
| PMS (D1 §3.8) | CUS |
| Retention per record type, health-data protection (D1 §3.9) | Kernel engine + DOC rules |
| Independence / SoD rules (D1 §3.11) | Kernel (rules), each plugin declares the SoD constraints of its transitions |
| External-origin documents, points of use (D1 §2, 4.2.4) | DOC |
| Regulatory roles per jurisdiction (D1 4.1.1) | DOC (QMS scope register) |
| Structured SOP, generated revision history, periodic review (D1B §4.1) | DOC |
| Hidden answer keys, pass mark, SOP revision on assessment (D1B §2.9) | PEO |
| Approved-vendor PO monitor, receipt quarantine (D1B §5) | SUP + SAP adapter |

## 4. Main interlocks between plugins (detailed in deliverable 3)

| Gate | Asked by | Answered by | If the answering plugin is not enabled |
|---|---|---|---|
| `doc.revision.make_effective` | DOC | PEO (required training complete, configurable, QM p47) | Tenant setting: not enforced but recorded, or block |
| `material.use` | OPS | Kernel lot status (set by SUP/QEV) | Always enforced: status is kernel data |
| `batch.start` | OPS | PEO (operator trained), EQP (equipment calibrated/maintained), VAL (process validated), kernel (material released) | Tenant setting per check |
| `lot.release` | OPS | QEV (no open NC/deviation on the lot), OPS (DHR complete, labels reconciled) | QEV absent → recorded |
| `supplier.approve` | SUP | SUP (agreement Effective if required), PEO (optional: SCM staff trained on SCM SOPs) | — |
| `audit.assign_auditor` | QEV | Kernel SoD (auditor ≠ own area) | Always enforced |

## 5. Build order and trade-offs

```mermaid
gantt
  dateFormat X
  axisFormat %s
  section MVP
  Kernel :k, 0, 4
  DOC :d, after k, 3
  PEO :p, after d, 2
  section Phase 2
  SUP (+SAP adapter read-only) :s, after p, 3
  QEV :q, after s, 3
  CUS :c, after q, 3
  MGT :m, after c, 2
  section Phase 3
  EQP :e, after m, 2
  VAL :v, after e, 2
  OPS :o, after v, 4
  DDV :x, after o, 3
```

(The bars show order only; effort sizing comes in deliverable 6.)

| Order | Reason |
|---|---|
| Kernel → DOC → PEO | Fixed MVP (CLAUDE.md). DOC is a prerequisite for every controlled form; PEO consumes DOC events, which proves the event bus |
| SUP first in Phase 2 | RGI supplied SCM SOPs, so SUP has the most real-world specification (D1B). It also proves the ERP adapter port. Its NC need is met by a minimal rejection record until QEV exists (then migrated through an event, not an import) |
| QEV, then CUS | NC/CAPA is consumed by SUP, CUS and OPS. Advisory notice/recall (H severity in D1) must exist before production records go live |
| MGT last in Phase 2 | Management review compiles inputs from QEV/CUS/SUP, so it is most useful once they exist. Change control may move earlier if RGI wants QA-003 digitised with DOC (open question for you) |
| EQP → VAL → OPS | OPS gates depend on EQP/VAL status; building them first means `batch.start` has real answers |
| DDV last | Open scope question (Q-009); the risk-file part can be pulled forward independently |

**Trade-offs:**
- **OPS is the largest plugin** (production, labelling, traceability, storage, SPC). Splitting it into OPS + TRC (traceability/storage) would exceed 10 plugins unless MGT absorbed something else. Recommendation: keep one plugin, with internal sub-modules and separate feature flags.
- **Lot status in the kernel** makes the kernel know a domain concept. The alternative (OPS owns status) would make SUP and QEV unusable without OPS, which is worse for a tenant that buys only SUP+QEV.
- **Change control in MGT vs QEV:** QEV would group all "event + impact assessment + actions" records. MGT keeps it next to QMS planning (5.4.2), which is how RGI's QM frames it. Either works through events.
- **Fewer, deeper plugins** means each plugin has more internal sub-features. Tenant entitlement is therefore per plugin, with per-feature flags inside (designed in deliverable 3).

## 6. Decision needed from you (not the Head of Quality)

- **Phase 2 order:** SUP → QEV → CUS → MGT as proposed, or should change control (MGT) or complaints/recall (CUS) come first for commercial reasons (other customers)?
