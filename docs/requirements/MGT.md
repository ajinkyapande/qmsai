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
