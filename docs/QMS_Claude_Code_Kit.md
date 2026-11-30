# QMS (ISO 13485:2016) — Claude Code Kit

Three things in this file:

1. **Part A** – `CLAUDE.md` starter (put in repo root; keep it short)
2. **Part B** – Master planning prompt (run ONCE in Plan Mode, produces the plan — no code)
3. **Part C** – Per-plugin prompt template (reuse for every plugin, and for every future change)

Folder to create before you start:

```
qms/
  CLAUDE.md
  docs/
    QMS_Claude_Code_Kit.md   <- this file
    source/            <- ISO_13485.pdf, Mind Map .docx, Quality Manual .pdf
    source/sops/       <- the 18 SCM SOP / form / training-record .docx files
    requirements/      <- one file per plugin, requirement IDs (e.g. DOC-REQ-012)
    architecture/      <- ARCHITECTURE.md, PLUGIN_CONTRACT.md, decisions/ (ADRs)
    plans/             <- one plan per plugin
    validation/        <- RTM (clause -> requirement -> test), CSV protocols
  kernel/              <- platform core
  plugins/             <- one folder per plugin
  tests/
```

---

## PART A — CLAUDE.md (starter)

```markdown
# QMS Platform — Reach Global India Pvt. Ltd. (ISO 13485:2016 / EU MDR 2017/745)

## What this is
Paperless QMS. Modular "kernel + plugins" architecture. Source of truth for
requirements: @docs/source/ (ISO 13485:2016, Mind Map brief QMS-DEV-BRIEF-2026-01,
Quality Manual RGI-QM-001 Rev 03). Never invent regulatory requirements; if unsure, ask.

## Company facts that shape the design
- Scope: design, manufacture, sale of sterilization packaging (reels, pouches, wraps),
  sterilization process indicators, PPE (gowns/coveralls), dental consumables.
- Sterilization (EtO), micro testing, stability studies, pest control are OUTSOURCED
  -> need supplier + quality-agreement control (ISO 13485 4.1.5, 7.4), not in-house sterilization modules.
- Installation and servicing are NOT applicable (justified in Quality Manual).
- Cleanroom ISO 7 for reel/pouch making. SAP is used by the company (vendor-validated).
- Document numbering style: RGI-SOP-<DEPT>-NNN (e.g. SCM, QA), forms RGI-SOP-SCM-007-F01-00
  (F = form no., last two digits = form revision), manual RGI-QM-001 Rev NN. Make patterns per-tenant config.

## Facts learned from Reach Global's real SOPs (see Appendix D for problems found)
- SOP layout (template RGI-SOP-QA-001-F01-00): header (SOP no., revision, effective date, revision-due date,
  copy no.), then Purpose, Scope, Definition, Health & Safety, Responsibility/Accountability, Material,
  Procedure, Calibrations, Process map, Reference, Cross reference, Annexures, Abbreviations, Revision history,
  and a Prepared By / Checked By / Approved By signature block. Model SOPs as STRUCTURED data and
  render this layout to PDF. Approval = 3-step workflow (author -> checker -> approver).
- Periodic review every 2 years (e.g. effective 02/01/2026, due 01/01/2028) is routine. Revision history
  entries like "No change, periodic revision" must be a first-class workflow, not a new document.
- Training: one Training Assessment Record per SOP per trainee (form RGI-SOP-QA-002-F03-00): 10 questions x 2 marks
  = 20 (true/false + fill-in-the-blank), trainer and trainee signatures. Pass mark not stated in source - ASK.
- The SAP in use looks like SAP Business One (screens: Business Partner Master Data, Item Master Data,
  Purchase Order, Goods Receipt PO, Landed Cost) accessed through Remote Desktop. CONFIRM with Quality/IT.
  SAP stays system of record for vendor master, item master, PO, GRN, landed cost and inventory.
  The QMS owns the QUALITY view only (vendor qualification status, quality agreements, evaluations,
  incoming-inspection results, supplier CAPA). Do NOT rebuild SAP functions. Build a read-only SAP adapter
  port first. Connectivity from Vercel to an RDP-hosted SAP is an open architecture question.
- Landed cost (SOP SCM-008) and SAP data-entry work instructions (SCM-004/005) are finance/ERP procedures:
  keep them as controlled documents, do not build modules for them.

## Product model
Multi-tenant SaaS sold to many medical-device companies (~100 users in total initially).
Reach Global India is tenant #1 / design partner, NOT a special case: nothing company-specific
may be hard-coded. Company specifics (SOP numbering, departments, workflows, retention periods,
enabled plugins) are per-tenant configuration.

## Multi-tenancy rules (non-negotiable)
- Shared database, shared schema. EVERY tenant-owned table has tenant_id (NOT NULL).
- PostgreSQL Row-Level Security on every tenant-owned table. The app sets the tenant per
  transaction (SET LOCAL app.tenant_id) and connects with a role that cannot bypass RLS.
- Automated tests must prove tenant A can never read/write tenant B data (API, jobs, files, search, exports).
- Object-storage paths are prefixed by tenant; access only via short-lived signed URLs.
- Audit trail and hash chain are per tenant. Numbering sequences are per tenant.
- Plugin enablement, workflows, retention rules and settings are per tenant.
- Vendor/super-admin access to tenant data is separate, minimal, time-boxed and audit-logged.
- Tenant data export (full, open format) and offboarding must be designed in from the start;
  records must remain retrievable for the retention period.
- Design so a large tenant can later be moved to a dedicated database without code changes.

## MVP scope (first release)
Kernel (auth, tenancy, RBAC, e-signature, audit trail, workflow engine, notifications, numbering,
file store) + DOC (document & records control) + PEO (training, auto-assigned from DOC revisions).
Everything else is later. SAP integration is later (design the port only).

## Architecture rules (non-negotiable)
1. Kernel never imports from plugins. Plugins never import from other plugins.
2. Plugins talk only through: (a) domain events on the event bus, (b) kernel "ports"
   (interfaces), (c) the Gate registry for interlocks. See docs/architecture/PLUGIN_CONTRACT.md.
3. Every plugin ships a typed manifest (plugin.manifest.ts, validated with a schema): id, version, depends_on, permissions,
   workflows, events published/subscribed, gates provided/consumed, ISO clauses covered.
4. Every state change on a regulated record goes through the kernel audit trail +
   e-signature service. No direct DB writes that bypass it.
5. Workflows are DATA (versioned state-machine definitions), not hard-coded if/else.
6. Closed records are immutable. Corrections = new version + reason-for-change.
7. Interlocks (hard stops) are non-bypassable except documented QA override
   with e-signature + reason code, itself audit-logged.

## Stack (decided)
TypeScript end to end. Next.js (App Router) + React, deployed on Vercel. PostgreSQL (managed,
external, Mumbai-region where possible) with a typed ORM + SQL migrations. Object storage for
files (Vercel Blob or S3). pnpm + Turborepo monorepo: packages/kernel, packages/plugins/*.

## Platform constraints (Vercel = serverless)
- No long-running processes, no local disk persistence, no Celery/Redis-style workers.
- Scheduled work -> Vercel Cron hitting idempotent route handlers.
- Long or retryable work -> durable queue/workflow (e.g. Vercel Workflow, Inngest or QStash).
  Every job must be idempotent and resumable.
- Plugins are compiled into the build and toggled by DB config (enable/disable).
  "Install" = a deployment, not a runtime download.
- All state lives in Postgres / object storage. Audit trail is append-only at DB level
  (no UPDATE/DELETE grants, hash-chained rows).
- Deploys: protected main branch, immutable deployments, lockfile committed, pinned versions.

## Commands
<fill: run tests, lint, type-check, migrate, run dev server>

## Workflow rules
- Plan first (Plan Mode) for anything touching more than one file or any workflow.
- Test first: write failing tests, then implement. Tag each test with requirement IDs:
  `@req("DOC-REQ-012")`. The RTM is generated from these tags.
- One plugin per branch/session. Small commits. Never refactor kernel inside a plugin branch.
- Pin every dependency version (software validation needs reproducible builds).
- After finishing: update docs/requirements/<plugin>.md, docs/validation/RTM, CHANGELOG.
- Requirements change: update the requirement file FIRST, then plan, then code.

## Working principles (adapted from the public "Karpathy-inspired" CLAUDE.md guidelines)
1. Think before coding. State assumptions. If something is ambiguous, present the options and ask;
   do not pick silently. If confused, stop and say what is unclear. Push back if a simpler way exists.
2. Simplicity first. Write the minimum code that meets the requirement; no speculative features,
   no abstraction for single-use code. EXCEPTION: the architecture, multi-tenancy, audit-trail and
   plugin rules in this file are requirements, not speculation. Follow them even when a shortcut is shorter.
3. Surgical changes. Touch only what the task needs. Match existing style. Do not refactor or delete
   unrelated code; mention it instead. Remove only the orphans your own change created.
   Every changed line must trace to a requirement ID or task.
4. Goal-driven execution. Turn each task into verifiable success criteria (tests first), state a short
   plan with a check per step, and loop until the checks pass. Never mark done without running them.
```

---

## PART B — MASTER PLANNING PROMPT

> Start Claude Code in the repo, press **Shift+Tab** until Plan Mode is on, then paste everything below the line.
> Output = documents only. No application code in this step.

---

```
You are acting as principal software architect AND ISO 13485 quality systems expert.

GOAL
Plan (not build yet) a paperless Quality Management System for a medical device
manufacturer, compliant with ISO 13485:2016. Plan every module in detail, but keep
the number of modules LIMITED, and use a PLUG-AND-PLAY (kernel + plugins) architecture
so modules can be added, removed, enabled or replaced independently, and so that
requirements can change later with minimal rework.

SOURCE DOCUMENTS (read ALL fully before planning; they are in docs/source/ and docs/source/sops/)
1. ISO_13485.pdf — the standard (binding source of requirements).
2. QMS_Paperless_Software_Workflow_MindMap.docx — developer brief proposing 26 modules (M-01..M-26)
   with triggers, inputs, logic, outputs, roles, links, and cross-cutting requirements.
3. RGI Quality Manual (RGI-QM-001 Rev 03, scanned PDF — use OCR/page images if text extraction fails) —
   describes the real company: scope, products, process flows, outsourced processes, SOP list,
   and clauses declared not applicable (installation, servicing).
4. 18 real supply-chain SOP files in docs/source/sops/: SCM-001 Vendor Identification, SCM-002 Vendor
   Quality Agreements (+ Annexure I agreement; two different files both labelled Rev 02), SCM-003 Vendor
   Registration (+ Approved Vendor List form), SCM-004 New Product Code in SAP, SCM-005 Purchasing,
   SCM-006 Verification of Purchased Product (+ Inspection of Goods Received form), SCM-007 Vendor
   Evaluation (+ two evaluation forms), SCM-008 Landed Cost, and four Training Assessment Records.
   Treat them as the real-world specification for DOC, PEO and SUP, AND as evidence of how the company
   actually works. Appendix D of docs/QMS_Claude_Code_Kit.md lists problems already found in them.

CONTEXT YOU MUST RESPECT
- Company: Reach Global India Pvt. Ltd. (brand ORO). Products: sterilization packaging
  (reels/pouches/wraps), sterilization indicators, PPE gowns, dental consumables.
- EtO sterilization, micro testing, stability studies and pest control are outsourced.
- Installation/servicing: not applicable. Cleanroom ISO 7. SAP exists and is vendor-validated.
- The company also targets EU MDR 2017/745 and Indian CDSCO requirements.
- SAP (probably Business One) is the ERP; see CLAUDE.md "Facts learned from real SOPs". The QMS owns the
  quality view of suppliers/items/receipts and links to SAP codes; it does not replace SAP.
- The first customer is Reach Global; its Head of Quality is the domain owner and signs off requirements.
  Reach Global must be a configuration of the product, never a hard-coded special case.
- Team size / budget are small: prefer boring, proven technology and few dependencies.

TASKS — do them in order, and STOP after each numbered deliverable for my review
where marked [REVIEW].

1. GAP ANALYSIS [REVIEW]
   Compare the 26-module brief against (a) every "shall" in ISO 13485:2016 clauses 4–8 and
   (b) the Quality Manual. Produce a table: clause -> covered by which brief module -> gap/risk.
   Specifically check and report on: 4.1.5 outsourced process control + written quality agreements,
   4.1.6 / 7.5.6 / 7.6 validation of software (incl. this QMS), 7.3 + ISO 14971 risk management file,
   7.5.1 labelling/packaging controls (lot/expiry label reconciliation), 7.5.6 special-process
   validation (heat sealing, lamination, printing) for sterile barrier products, 7.5.8 product status
   and concessions and returned product, 8.3.3 advisory notices/recall, 8.5.1 post-market
   surveillance, 4.2.5 retention rules, 5.2 customer focus, 5.5.1 independence of verifiers.
   Also flag anything in the brief that is NOT required by ISO 13485 (so we can mark it optional)
   and anything in it that conflicts with the Quality Manual (e.g. in-house sterilization module
   when sterilization is outsourced). Do not hard-code regulatory deadlines; mark them
   "configurable — to be confirmed by Regulatory Affairs".

1B. SOP ANALYSIS [REVIEW]
   Analyse the 18 SOP files in depth. For each SOP/form/record produce: purpose, actors/roles,
   triggers, steps as a state machine, records produced, SAP touchpoints, ISO 13485 clauses it satisfies,
   and what the paperless system should automate, enforce (interlock) or leave manual.
   Then: (a) reconcile Appendix D findings and add any you find; (b) propose the structured data model for
   an SOP (sections as data, revision history, signatures) and for each form; (c) specify the SUP plugin
   from these SOPs (vendor lifecycle: identify -> classify A/B/C -> compare -> register -> quality
   agreement -> approve -> purchase -> receive/inspect -> evaluate -> improve), including which
   data comes from SAP; (d) propose seed data from these files to test DOC, PEO and SUP workflows;
   (e) list questions for the Head of Quality. Do not decide ambiguous procedure points yourself.

2. MODULE CONSOLIDATION [REVIEW]
   Propose at most 10 plugins plus one kernel, consolidating M-01..M-26. Starting hypothesis
   (challenge it if you have a better split):
     KERNEL: auth/RBAC, e-signature, audit trail, workflow engine, notification+scheduler,
             numbering, file store, record store + retention, event bus, gate registry,
             plugin registry, reporting/export, master data (users, departments, products,
             suppliers, equipment, customers, lots).
     DOC  Document & Records Control            (M-01, M-02, part of M-03)
     MGT  Management System                     (M-03, M-04, M-05, M-06, M-07)
     PEO  Training & Competence                 (M-08)
     EQP  Equipment, Calibration, Environment   (M-09, M-10, M-19)
     DDV  Design, Risk File, Realization Plan   (M-11, M-13, device file)
     SUP  Purchasing, Suppliers, Outsourcing    (M-14 + 4.1.5)
     OPS  Production, DHR, Traceability, Storage(M-15, M-17, M-18, order review M-12)
     CUS  Customer, Complaints, Vigilance, Advisory notices (M-12/M-20/M-21)
     QEV  Quality Events: NCR, CAPA, Internal Audit (M-22, M-24, M-26)
     ANA  Monitoring, SPC, Data Analysis, Dashboards (M-23, M-25)
     VAL  Process & Software Validation         (M-16 reshaped + 4.1.6)
   For each plugin give: purpose, ISO clauses covered, what is explicitly OUT of scope,
   and a priority (MVP / Phase 2 / Phase 3). Recommend a build order. Explain trade-offs.

3. ARCHITECTURE [REVIEW]
   Write docs/architecture/ARCHITECTURE.md and PLUGIN_CONTRACT.md covering:
   - Technology: FIXED as TypeScript + Next.js/React on Vercel + managed PostgreSQL + object storage
     (see CLAUDE.md "Stack" and "Platform constraints"). Do not re-decide this. Instead: choose the ORM,
     auth library, job/queue/workflow service, PDF generation approach, and DB host, with justification,
     and flag any requirement in the brief that is hard on serverless (e.g. sensor feeds, long reports,
     large PDF binders such as the DHF/DHR compile, scheduled escalations) with a concrete solution.
     Also address: Vercel region choice vs data residency in India, DB backups/restore testing,
     and what evidence we need from Vercel and the DB vendor for supplier control and software
     validation (ISO 13485 4.1.5 / 4.1.6).
   - Plugin manifest schema (plugin.manifest.ts): id, version, depends_on (with version ranges),
     optional_depends_on, permissions, workflows, events published/subscribed, gates provided/consumed,
     menu items, dashboard widgets, settings schema, ISO clauses covered.
   - Plugin lifecycle on serverless: add (code + deploy), enable, disable (DB flag), upgrade,
     migrate data, retire (records must never be deleted when a plugin is disabled or retired).
   - Inter-plugin communication: event bus (names, payload schema, versioning, delivery guarantees),
     ports (interfaces such as TrainingStatusProvider, EquipmentStatusProvider,
     MaterialStatusProvider), and the GATE REGISTRY for interlocks: e.g. OPS asks
     gates.check("batch.start", ctx); EQP, PEO, SUP each register a check. Define behaviour when a
     providing plugin is not installed (configurable: not enforced but recorded / block).
   - Workflow engine as data: state-machine definition format, transitions, required roles,
     e-signature meaning per transition, SLA/due dates, escalation. Versioning of workflow definitions.
   - Audit trail + e-signature design (user, timestamp, reason, meaning of signature,
     hash-chaining or equivalent tamper evidence). Closed-record immutability.
   - RBAC with segregation of duties (preparer != approver; auditor != auditee).
   - Data model: kernel master data + per-plugin entities (ER diagrams in Mermaid).
   - Extensibility for change: configuration vs code, feature flags, how a changed requirement
     flows from requirement file -> plan -> tests -> code -> RTM, backwards compatibility rules,
     semantic versioning of plugins and of the event/port contracts.
   - Deployment model (on-prem vs cloud), backups, disaster recovery, time sync, data residency.
   - Integration: SAP (decide system of record for items, POs, batches, inventory; propose an
     adapter plugin interface rather than rebuilding SAP), email/SMS, barcode/DataMatrix,
     optional sensor feed for cleanroom monitoring.
   - Multi-tenancy: confirm or challenge the shared-schema + RLS approach in CLAUDE.md; define
     tenant provisioning, per-tenant config, per-tenant plugin entitlement/licensing, tenant
     export/offboarding, noisy-neighbour limits, and how a tenant could move to a dedicated DB.
   - Vendor obligations: what evidence the SaaS vendor must supply to customers for their own
     software validation (4.1.6): validation package, release notes, traceability matrix,
     change notifications, supplier-audit support.
   - Security: authentication, password/session policy, encryption, backup, privacy for
     health information in records (4.2.5).

4. PER-PLUGIN PLANS [REVIEW each, one at a time]
   For every plugin create docs/requirements/<ID>.md and docs/plans/<ID>.md using
   the template in Part C of docs/QMS_Claude_Code_Kit.md (or the structure below):
   user stories, numbered requirement IDs (<ID>-REQ-NNN) each traced to an ISO clause,
   data entities, workflows/state machines, interlocks, events in/out, gates in/out,
   permissions, screens, reports/records generated, notifications, acceptance criteria,
   test strategy, risks, open questions, and a task breakdown small enough for one
   Claude Code session each.

5. VALIDATION & TRACEABILITY PLAN [REVIEW]
   Plan computer system validation of this software (risk-based, GAMP-5-style categories,
   proportionate per 4.1.6). Define the RTM: ISO clause -> requirement ID -> test -> result.
   Define how the RTM is generated automatically from test tags. Define change control for
   the software itself (config changes vs code changes).

6. ROADMAP & OPEN QUESTIONS
   Phased roadmap (kernel -> MVP plugins -> later), effort sizing (S/M/L), and a list of
   questions you need answered by me/Quality/Regulatory. Do not guess answers.

RULES
- Cite ISO clause numbers for every requirement. Never invent a requirement; mark assumptions.
- Prefer fewer, deeper modules over many shallow ones.
- If the three documents disagree, list the conflict and ask — do not silently choose.
- Keep every document concise and skimmable; use tables and Mermaid diagrams.
- Do not write application code in this step.
- At each [REVIEW] marker, summarise in <=15 lines and wait for my go-ahead.
```

---

## PART C — PER-PLUGIN PROMPT TEMPLATE (reuse for every plugin and every future change)

### C1. Planning a plugin (Plan Mode)

```
Plan the <PLUGIN_ID> plugin.

Read: @docs/architecture/ARCHITECTURE.md @docs/architecture/PLUGIN_CONTRACT.md
      @docs/requirements/<PLUGIN_ID>.md and the relevant ISO 13485 clauses in @docs/source/.

Produce docs/plans/<PLUGIN_ID>.md containing:
1. Scope and explicit non-scope
2. Requirements table: ID | ISO clause | statement | priority | test approach
3. Entities and fields (with who owns/edits each)
4. Workflow state machines (Mermaid) + roles + e-signature meaning per transition
5. Interlocks: gates provided / gates consumed, with failure behaviour
6. Events published / subscribed (payload schemas)
7. Permissions matrix and segregation-of-duties rules
8. Screens and reports (what record each produces, what is exportable as PDF/Excel)
9. Notifications / schedules / escalations
10. Edge cases and failure modes (concurrent edits, overdue items, user leaves company,
    superseded documents, retroactive corrections)
11. Test plan (unit, workflow, permission, audit-trail assertions) with requirement-ID tags
12. Task breakdown: ordered tasks, each completable in one session, each with its
    definition of done
13. Open questions for Quality/Regulatory

Do not write code. Ask me before assuming anything not in the sources.
```

### C2. Building a plugin (after the plan is approved)

```
Implement task <N> from @docs/plans/<PLUGIN_ID>.md.

Process:
1. Write failing tests first, tagged with requirement IDs. Show me they fail.
2. Implement the minimum to pass. Respect the plugin contract: no cross-plugin imports,
   all state changes through kernel audit + e-signature services.
3. Run tests, linter and type-check. Fix until green.
4. Update docs/requirements/<PLUGIN_ID>.md status, regenerate the RTM, add CHANGELOG entry.
5. Summarise what changed, what is not done, and any decision that needs my input.
Stop after this task; do not start the next one.
```

### C3. Changing a requirement later

```
Requirement change for <PLUGIN_ID>: <describe change and reason>.

1. Identify affected requirement IDs, ISO clauses, workflows, events, gates, tests,
   and other plugins that consume them (impact analysis table).
2. Propose updates to docs/requirements/<PLUGIN_ID>.md FIRST. Wait for my approval.
3. Then plan the code/test changes, flag any contract version bump (event/port/gate),
   data migration, and revalidation needed.
4. Implement test-first, update RTM and CHANGELOG.
```

### C4. Independent review (use a fresh session or a reviewer subagent)

```
Review the diff for <PLUGIN_ID> as an ISO 13485 auditor and a security reviewer.
Check: every requirement has a test; audit trail on every regulated state change;
e-signature meaning captured; no bypass of interlocks; no cross-plugin imports;
closed records immutable; segregation of duties enforced; no secrets in code.
List findings by severity. Do not fix anything; report only.
```


---

## APPENDIX D — Findings from the supplied SOPs (resolve with the Head of Quality BEFORE digitising)

Digitising a procedure turns its flaws into enforced behaviour, so these should be settled first.
Where the source is unclear this is stated as a question, not a conclusion.

**Document control problems (these are exactly what the DOC and PEO plugins must prevent)**

| # | Finding | Source |
|---|---|---|
| 1 | Two different documents both labelled SCM-002 Rev 02, effective 01/01/2026: a short 2-page version and a detailed 6-page version. | SCM-002 (two files) |
| 2 | The SCM-007 training record cites "SOP Rev 01" but the SOP is Rev 02. | QA-002-F03 for SCM-007 |
| 3 | SCM-001 header says Rev 01 with blank effective date; its revision history lists Rev 02 dated 20/05/2024. | SCM-001 |
| 4 | Revision histories for SCM-002 cite "Point no. 3, 5, 7.4, 11", which do not match the SOP's numbering. SCM-003 Rev 01 says "vendor approval criteria are added" but no criteria appear in the text. | SCM-002, SCM-003 |
| 5 | SCM-003 steps 7.2.3-7.2.6 repeat each other (accounts verification twice; 7.2.5 adds Quality, 7.2.3 does not). | SCM-003 |
| 6 | Annexures referenced but not supplied: SCM-001 F01 (URS), F02 (Vendor Comparison), F03 (ABC chart), SCM-003 F01 (Vendor Registration Form). SCM-003 cites F01-01 while others are -00. | SCM-001, SCM-003 |
| 7 | Training record questions contradict the SOP: SCM-007 asks about "at least one supply" while the SOP says three; one item says "Vendor Agreement" where the SOP says improvement. Answer ticks look pre-filled. | QA-002-F03 for SCM-007 |

**Supplier-control gaps against ISO 13485 clause 7.4 and related clauses**

| # | Finding | Clause |
|---|---|---|
| 8 | SOP 001 requires 2+ suppliers only for Class A; SOP 005 says "at least two vendors for every requirement". Which applies? | 7.4.1 |
| 9 | Evaluation form (SCM-007 F01) has blank weightages, tick-box Ok/Good/Excellent only, no numeric score, no pass threshold, no consequence (re-qualify, restrict, disqualify). Criteria are mostly commercial. | 7.4.1 |
| 10 | Risk class (ABC) from SOP 001 is not linked to evaluation frequency, incoming-inspection level or agreement depth. Standard requires criteria and controls proportionate to risk. | 7.4.1, 7.4.3 |
| 11 | Incoming inspection (SCM-006) is mostly document and visual checks by Supply Chain/warehouse. No sampling plan, no QC release step, no quarantine/approved/rejected status. | 7.4.3, 7.5.8 |
| 12 | Inspection form lacks PO number, invoice number, lot/batch number, expiry. Needed for traceability. | 7.5.9 |
| 13 | Rejections go to the supplier (report, samples, request for CAPA) but there is no internal nonconformance record or decision (use, return, concession). | 8.3 |
| 14 | No documented rule that POs may only be raised to approved vendors beyond "purchase is made only from approved vendors". SAP cannot enforce this on its own. This is a good interlock for the QMS gate. | 7.4.1 |
| 15 | Vendor Quality Agreement template (SCM-002 Annex I) is written in pharmaceutical style (CGMP, WFI, media challenge) and is headed "Technical Agreement" between RGI and "Customer Details". May not fit device material suppliers and EtO sterilizer. | 4.1.5, 7.4.2 |
| 16 | Agreement review "every five years" vs performance review "quarterly/annually" vs evaluation "once a year in March". Confirm intended cadence per risk class. | 7.4.1 |
| 17 | SCM-003 mentions "verify all statutory compliances" and Quality involvement, but who approves a vendor (Quality or SCM) is not clear; SCM-002 says Quality Manager approves agreements. | 7.4.1 |

**Questions for the Head of Quality**

1. Pass mark for a training assessment? Retake rules? Who may act as trainer?
2. Is SAP Business One? Who administers it? Is it reachable from the internet, or only via Remote Desktop / VPN?
3. Which SCM-002 version is the real one? Which annexures exist in controlled form?
4. Intended supplier risk classes and the controls for each (A/B/C): inspection level, evaluation frequency, agreement needed, audit needed?
5. Evaluation scoring: weights, minimum acceptable score, actions below threshold?
6. Is there a QC release/quarantine step in practice that is just not written down?
7. Are the departments SCM, QA, QC, PR, HR, MKT the right list for roles and numbering? Who may approve each document type?
8. Retention periods the company uses for each record type (the standard sets only a floor)?
