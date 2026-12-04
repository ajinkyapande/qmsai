# Design and development

**ISO 13485:** 7.3 (design and development)

## What this module is for
When a company designs a product, the standard requires a **controlled process**: a plan, written requirements, specifications that meet them, reviews, proof the design meets the requirements (verification) and the user needs (validation), a handover to production (transfer), and control of changes. This module keeps one **design project** with all of that, the "design file".

> **Optional per company.** Whether design control is in the scope of a company's quality system is a company decision (Q-009). The module can be switched off.

## Key ideas
- **Plan:** the stages of the project (each can be marked a **review point**), who does what and the resources.
- **Design input:** a requirement the design must meet (functional, regulatory, standard, risk output, earlier design). Approved with a signature, then frozen.
- **Design output:** a specification or document that satisfies one or more inputs. Approved with a signature, then frozen.
- **Verification:** proof that an output meets its input (test, with the reason the sample size is enough).
- **Validation:** proof the finished design meets the intended use, on a **representative product** (with the reason it is representative).
- **Transfer:** handing the design to production (work instructions, line trial).
- **Design change:** a change after approval, with its significance and effect on delivered product and risk.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `ddv.admin` | Configure design-project numbering | Design control administrator (controller) |
| `ddv.approve` | Approve plans, inputs, outputs, design changes and project completion | Design approver (approver) |
| `ddv.manage` | Create design projects, record inputs, outputs, transfer and design changes (project manager) | Design project manager (author) |
| `ddv.review` | Record design reviews, verification and validation | Design reviewer (reviews, V&V) (checker) |

## Statuses
`planning` → `development` → `completed` (final), or `cancelled`.

## The flow
1. **Create the project** (project manager): product, intended use, manager, plan stages (one per line; end a line with **\*** for a review point), responsibilities, resources, optional risk-file reference. The project gets a number (RGI-DP-…).
2. **Inputs:** add each requirement (draft); the approver **approves** it with a signature.
3. **Outputs:** add each output, tick the approved inputs it covers, then the approver approves it.
4. **Approve the plan** (approver, signed): development starts.
5. **Review** (reviewer, signed): at each stage, with participants, findings and the decision **proceed** or **actions required**.
6. **Verify** each approved input (reviewer, signed): method, acceptance criteria, **reason for the sample size**, protocol and report, result.
7. **Validate** (reviewer, signed): representative product and why, optional clinical or performance evaluation, report, result.
8. **Transfer** (project manager, signed): record each item.
9. **Complete** (approver, signed). **Refused with reasons** unless: every approved input has an approved output and a **passing verification**; validation has **passed**; every **review point** has a "proceed" review; there is at least one transfer item and all passed; and **no design change is waiting for a decision**.
10. **Design changes** can be proposed during development and **after completion**. The approver approves or rejects with a signature and reason. Approval sends a message that change control can use.

The **Traceability** table on the project page shows each input with its outputs and its verification result.

### Design projects

**Where:** menu **Design**

Lists projects with manager, status and how many approved inputs are verified.

**Step by step:**
1. Press **+ New project**, fill the form and save.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Product or family | text | Yes | The product or product family being designed. |
| Intended use | text | Yes | What the product is meant to be used for. Everything in design is judged against this. |
| Project manager | choose: {u.name} | No | The person who leads the project and may add inputs, outputs and transfer items. |
| Plan stages (one per line; end a line with * for a design review point) | long text | Yes | The phases of the design project, one per line. A trailing * marks a formal design review. |
| Responsibilities | text | Yes | Who does what in the project. |
| Resources | text | Yes | People, equipment and budget planned. |
| Risk file reference (optional) | text | No | Number of the risk management file for the product. |


### One design project (the design file)

**Where:** menu **Design**, then open a project

Shows the plan, inputs, outputs, traceability, reviews, verification, validation, transfer items, design changes and the completion form.

**Step by step:**
1. Add inputs, then approve them.
2. Add outputs covering approved inputs, then approve them.
3. Approve the plan.
4. Record reviews, verification, validation and transfer items.
5. Complete the project; read the reasons if it is refused.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Result | choose: Pass, Fail | No | Pass or fail. Only a pass counts for completion. |
| Ref | text | Yes | A short reference for the input or output, for example IN-1 or OUT-1. |
| Type | choose: Functional / performance, Regulatory, Standard, Risk output, Earlier design, Other | No | The kind of input: functional or performance, regulatory, standard, risk output, earlier design, other. |
| Source | text | Yes | Where the requirement comes from (standard, customer brief, regulation). |
| Requirement | text | Yes | What the design must achieve, in a testable sentence. |
| Document | text | Yes | The document number of the specification the output points to. |
| Description | text | Yes | What the design change is. |
| Acceptance criteria | text | Yes | The pass/fail limit that a test or output must meet, written before testing (for example 'seal strength at least 1.5 N'). |
| Stage | choose: {s.name} | No | The plan stage being reviewed. |
| Decision | choose: Proceed, Actions required | Yes | The review decision, or the decision on a design change (approve or reject). |
| Findings | text | Yes | What the review or audit found. |
| Input | choose: {i.ref} | No | The approved input being verified. |
| Method | text | Yes | How verification was done (for example a peel test). |
| Rationale for the sample size | text | Yes | Why that number of samples is enough. ISO asks you to justify it. |
| Protocol | text | Yes | The test plan reference. |
| Report | text | Yes | The report reference. |
| Date | date | Yes | The day the event happened or the record applies to. |
| Summary | text | Yes | Short statement of what was done and the outcome. |
| Representative product | text | Yes | The product used for validation because it stands for the whole family. |
| Why this product | text | Yes | Why this product is representative of the family. |
| Clinical / performance evaluation (optional) | text | No | Reference to the clinical or performance evaluation report supporting that the design works as intended. |
| Item | text | Yes | The design-transfer item (for example "Work instruction issued"). |
| Notes | text | Yes | Remarks on the transfer item. |
| Decision | choose: Approve, Reject | No | The review decision, or the decision on a design change (approve or reject). |
| Reason | text | Yes | Why you take the action; required. |
| Significance | text | Yes | How important the change is, in your own classification. |
| Effect on product already delivered | text | Yes | Whether the change affects products already shipped to customers, and how. |
| Effect on risk | text | Yes | How the change affects risk to patients or users (links to the risk file). |
| Re-verification needed | choose: Yes, No | No | Whether the design change means verification must be repeated. |
| Re-validation needed | choose: No, Yes | No | Whether the design change means validation must be repeated. |
| Change-control number (optional) | text | No | The number of the related change request in the Changes module, if one exists. |
| Covers (approved inputs) | tick boxes | No | Tick the approved design inputs this output satisfies. |
| Participants | tick boxes | No | People who took part. |


## What the system refuses
- Completing the project before the design file is whole (the refusal lists what is missing).
- Signing with a wrong password; approving without the approver permission.
- Changing an approved input or output (replace it with a reason instead).
