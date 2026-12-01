# MGT — Management System: Requirements (part 1: change control)

**Plugin:** MGT · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 4.1.4, 5.4.2; brief QMS-DEV-BRIEF M-05 "QMS Planning & Change Impact"; Quality Manual
RGI-QM-001 p46 (Change Control SOP QA-003 covers designs, artworks, process, test method, equipment location, facility);
D2 change 7 (change control lives in MGT; design changes link from DDV by event).

**Conventions:** as in [DOC.md](DOC.md). Values the sources do not give (change classes, which functions assess which
type, action templates, whether the approver must differ from the initiator) are tenant data without defaults; the demo
seed fills them and is marked as demo.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| MGT-REQ-001 | An MGT admin defines assessing functions (e.g. QA, Production, Regulatory, Engineering: each mapped to a role) and change types (e.g. design, artwork, process, test method, equipment location, facility), each with the functions that must assess it and an action template (documents to revise, training, validation). Audited | 4.1.4; brief M-05; QM p46 | M |
| MGT-REQ-002 | A change initiator raises a change request: type, title, description, reason, impacted processes / ISO clauses, risk assessment, target implementation date and resources. It is numbered from the tenant's numbering scheme and can be edited only while it is a draft | 4.1.4, 5.4.2; brief M-05 | M |
| MGT-REQ-003 | The change runs on a versioned workflow definition: Draft → Impact assessment → Implementation → Closed, or Rejected / Cancelled. Submitting, approving, rejecting and closing are e-signed; rejecting and cancelling need a reason | 4.2.4, 4.2.5; CLAUDE.md rule 5 | M |
| MGT-REQ-004 | Each required function records a signed impact assessment: impact on the QMS, impact on the device and its regulatory status, whether an authority must be notified, comments. One per function, by a holder of that function's role. The QA disposition is blocked until every required function has assessed | 4.1.4; brief M-05 | M |
| MGT-REQ-005 | When the change is approved, its action checklist is generated from the type's template; more actions can be added. Each action has an owner and a due date (with reminders) and is completed with evidence or cancelled with a reason | 4.1.4; brief M-05 | M |
| MGT-REQ-006 | An action that names a controlled document is completed automatically when a new revision of that document becomes effective after the change was approved (DOC event; MGT does not read DOC) | brief M-05 (link M-01) | M |
| MGT-REQ-007 | The QA Head closes the change with closure evidence and an e-signature only when every action is done or cancelled; a closed, rejected or cancelled change cannot be changed. Assessors, action owners, the QA Head and the initiator are notified at their steps | 4.1.4, 4.2.5; brief M-05 | M |
| MGT-REQ-008 | Change register and "my change tasks" lists; per-change audit trail; every MGT table tenant-isolated; actions need `mgt.admin`, `mgt.change.raise`, `mgt.change.assess` or `mgt.change.approve` | 4.2.5; CLAUDE.md | M |

## Part 2: quality policy and objectives (brief M-04; ISO 13485 5.3, 5.4.1)

Sources: brief M-04 (objective statement, KPI metric, target value, owner, timeline; actual vs target with RAG status;
escalation if Red for 2 consecutive periods; roles Management Representative and department heads); D1 gap analysis
5.3 ("understood" needs evidence such as acknowledgement), 5.4.1 (measurable objectives), §4 (RAG mechanism and
escalation are optional, Q-035). Auto-pulled KPI values need QEV/CUS (later); the quarterly PDF/PPT report is later.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| MGT-REQ-010 | Top management (`mgt.policy.approve`) publishes the quality policy as a new numbered version with an e-signature and an optional review-due date; every version is kept and the current one is shown to all users | 5.3; brief M-04 | M |
| MGT-REQ-011 | Publishing a policy version notifies every active user, who confirms they have read and understood it; the system lists who has and has not confirmed the current version | 5.3 (communicated, understood); D1 5.3 | M |
| MGT-REQ-012 | The Management Representative (`mgt.objective.manage`) defines measurable quality objectives: reference, statement, KPI metric and unit, direction (higher or lower is better), target, owner, department, measurement period and timeline. Changes and retirement need a reason and are audited with before/after | 5.4.1; brief M-04 | M |
| MGT-REQ-013 | The objective owner or the Management Representative records the actual value for a period; a second value for the same period is a correction with a reason, and earlier values are kept | 5.4.1, 4.2.5 | M |
| MGT-REQ-014 | Each period is rated against the target: met (green) or not met (red); if the tenant sets an amber band (percent of target), a miss within the band is amber. Optionally (tenant setting, off by default) holders of a chosen permission are notified after N consecutive red periods | brief M-04; D1 §4 (optional, Q-035) | S |
| MGT-REQ-015 | Objectives dashboard: every active objective with its latest value, status and trend, and each objective's full measurement history | 5.4.1; brief M-04 | M |

## Part 3: roles, responsibility and communication (brief M-06; ISO 13485 5.5.1–5.5.3)

Sources: brief M-06 (role name, reporting line, RACI per process, MR designation; live org chart and RACI matrix;
internal communication / meeting minutes log; roles HR/Admin and QA Head; trigger org change, new role, annual review);
D1 5.5.1 (documented responsibilities and interrelation; a document suffices for the org chart), 5.5.2 (MR = Head
QA/QC, QM p54), 5.5.3 (communication covered by meetings, HR-005). System access stays in the kernel RBAC: positions
only name the roles their holders should have, and the system shows mismatches.

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| MGT-REQ-020 | HR/Admin (`mgt.org.manage`) maintains positions: title, department, reporting line (another position), holders (users) and the system roles the position needs; a holder missing one of those roles is flagged. Changes are audited | 5.5.1; brief M-06 | M |
| MGT-REQ-021 | HR/Admin maintains the processes and the RACI matrix (Responsible, Accountable, Consulted, Informed per process and position). Changes are audited | 5.5.1; brief M-06 | M |
| MGT-REQ-022 | The QA Head (`mgt.org.approve`) approves the current org chart and RACI matrix as a numbered, signed, read-only version (org change or annual review); every version is kept | 5.5.1, 4.2.4; brief M-06 trigger | M |
| MGT-REQ-023 | Top management (`mgt.policy.approve`) appoints the Management Representative with an e-signature and a start date; the appointment history is kept and the current MR is shown | 5.5.2; brief M-06 | M |
| MGT-REQ-024 | Holders of `mgt.comm.log` record internal communications (meeting, notice, other): date, subject, participants, summary or minutes, decisions. Entries are append-only; a correction is a new entry that points to the corrected one with a reason | 5.5.3; brief M-06 | M |
