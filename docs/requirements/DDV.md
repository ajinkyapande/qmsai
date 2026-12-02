# DDV — Design control: Requirements (part 1: design projects, ISO 13485 7.3)

**Plugin:** DDV · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-02. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 7.3.1–7.3.10; brief M-13 (design and development, DHF); D1 gap analysis rows 7.3.1–7.3.10
(sample-size rationale for verification, rationale for the representative product in validation); D2 changes (design
changes are a DDV subtype linked to MGT change control by event; the plugin is enabled per tenant).

**Open question (data, not code):** **Q-009** is 7.3 in or out of the scope of the tenant's QMS? The Quality Manual
contradicts itself. DDV is therefore a plugin the tenant enables; nothing else depends on it. Stage names, review
points and the meaning of "significance" of a design change are the tenant's data, not defaults.

**Later (not in this part):** risk management file (ISO 14971; structure comes from the tenant's SOP, Q-009 and the
risk SOP) and `RiskFileProvider`; design-file PDF binder (not required by 7.3.10); clinical-evaluation content;
realization planning (7.1).

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| DDV-REQ-001 | A DDV admin sets the numbering scheme for design projects. Audited | 7.3.1 | M |
| DDV-REQ-002 | A design project is created for a product or family: name, intended use, project manager, and the design plan: stages (each marked as a review point or not), responsibilities, resources and notes; optional reference to the risk file. Numbered per tenant. The plan is approved with an e-signature before development starts | 7.3.2; brief M-13 | M |
| DDV-REQ-003 | Design inputs are recorded with a type (functional or performance, regulatory, standard, risk output, earlier design, other), requirement text and source, and approved with an e-signature. An approved input cannot be edited: it is superseded by a new draft with a reason | 7.3.3 | M |
| DDV-REQ-004 | Design outputs are recorded with description, document reference, acceptance criteria and the inputs they cover, and approved with an e-signature. An approved output cannot be edited: it is superseded with a reason | 7.3.4 | M |
| DDV-REQ-005 | A design review records the plan stage, participants (active users), findings and a decision (proceed or actions required), signed. Records are append-only | 7.3.5 | M |
| DDV-REQ-006 | Verification is recorded per approved input: method, acceptance criteria, rationale for the sample size, protocol and report references, date, result, summary, signed. Append-only; the latest record per input counts | 7.3.6 | M |
| DDV-REQ-007 | Validation is recorded with the representative product, the rationale for choosing it, optional clinical or performance evaluation reference, report reference, date, result, summary, signed. Append-only; the latest record counts | 7.3.7 | M |
| DDV-REQ-008 | Design transfer items are recorded with result and notes, signed. Append-only; the latest record per item counts | 7.3.8 | M |
| DDV-REQ-009 | A design change is proposed with description, significance, effect on product already delivered, effect on risk, whether it needs re-verification or re-validation, and an optional change-control (MGT) number; approved or rejected by `ddv.approve` with an e-signature and reason. Approval publishes `ddv.change.approved` | 7.3.9; D2 | M |
| DDV-REQ-010 | The project completes with an e-signature only through a mandatory gate: ≥ 1 approved input; every approved input covered by an approved output and with a passing latest verification; a passing latest validation; every review-point stage has a review with the decision proceed; ≥ 1 transfer item and every latest transfer item passed; no design change awaiting decision | 7.3.2, 7.3.4–7.3.8 | M |
| DDV-REQ-011 | Project status runs on a versioned workflow (planning → development → completed; cancel with a reason). Inputs and outputs may be added in planning and development; reviews, verification, validation and transfer only in development. Completed or cancelled projects cannot change except for design changes after completion | CLAUDE.md rules 5, 6 | M |
| DDV-REQ-012 | The design file of a project (plan, inputs, outputs, reviews, verification, validation, transfer, changes, with signer and date), a traceability matrix input → outputs → verification, a register of projects, a history per project, and tenant isolation | 7.3.10, 4.2.5 | M |
