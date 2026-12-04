# Organisation, responsibilities and internal communication

**ISO 13485:** 5.5.1 (responsibility and authority), 5.5.2 (Management Representative), 5.5.3 (internal communication)

## What this module is for
The company must show **who does what**: positions, who reports to whom, who is responsible for each process, and who is the **Management Representative** (MR), the person who reports on the QMS to top management. It also keeps a **log of internal communication** such as meetings and notices.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `mgt.comm.log` | Record internal communications and meeting minutes | Communication log (controller); HR/Admin (organisation) (admin) |
| `mgt.org.approve` | Approve the org chart and RACI matrix (QA Head) | QA Head (organisation approval) (approver) |
| `mgt.org.manage` | Maintain positions, processes and the RACI matrix (HR/Admin) | HR/Admin (organisation) (admin) |

## Organisation: key ideas
- **Position:** a job such as *Head QA/QC*, with a department, who it **reports to**, who **holds** it and which **system roles** the position needs.
- **Process:** a quality-system process such as *Change control*.
- **RACI matrix:** for each process, each position is **R**esponsible, **A**ccountable, **C**onsulted or **I**nformed.
- **Approval:** the QA Head approves the organisation (signed). Every approval is a numbered version; older versions are kept.
- **Management Representative:** top management appoints the MR with a signature and a start date.

## The flow
1. **Positions** (HR/Admin): add or change a position. Choose **Reports to** to build the chart.
2. **Processes** (HR/Admin): add a process.
3. **RACI** (HR/Admin): choose the process and set a letter for each position.
4. **Approve the organisation** (QA Head, signed) with a reason.
5. **Appoint the MR** (top management, signed).

### Organisation, RACI and Management Representative

**Where:** menu **Organisation**

Shows the org chart, the RACI matrix, the approval history and the current MR, with the forms to maintain them.

**Step by step:**
1. Add positions and processes, then set the RACI letters.
2. QA Head: **Approve** with a reason and a signature.
3. Top management: choose the **Person** and **From** date and sign to appoint the MR.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Reason (e.g. annual review, organisation change) | text | Yes | Why the organisation is being approved now. |
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically with the meaning “Organisation and responsibilities approved”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Person | choose: {u.name} | No | The person being appointed Management Representative. |
| From | date | Yes | The date the appointment starts. |
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically with the meaning “Management Representative appointed”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Key (e.g. qa_head) | text | Yes | A short code for the position: lower-case letters and underscores. |
| Title | text | Yes | The job title shown on the chart. |
| Department | text | No | The department the position belongs to. |
| Reports to | choose: — top —, {p.title} | No | The position this one reports to. |
| Key (e.g. change_control) | text | Yes | A short code for the process. |
| Name | text | Yes | The process name. |
| Process | choose: {p.name} | No | The process whose RACI you are setting. |
| Holders | tick boxes | No | The people who currently hold the position. |
| System roles this position needs | tick boxes | No | What the system should let a person in this position do. |


## Communication log: the flow
1. **New entry** (keeper): date, **Kind** (meeting, notice, e-mail), **Subject**, **Summary or minutes**, **Decisions**, **Participants**.
2. **Correct** an entry: you cannot edit it. A correction is **a new entry** that points to the old one and gives a **Reason for the correction**; the old entry stays visible.

### Internal communication log

**Where:** menu **Communication**

Lists entries newest first with a link to correct each.

**Step by step:**
1. Press **+ New entry**, fill the form and save.
2. To correct, press **Correct** on an entry, change the text and give the reason.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Date | date | Yes | The day the communication took place. |
| Kind | choose: {v} | No | Meeting, notice, e-mail or other. |
| Subject | text | Yes | What it was about. |
| Summary / minutes | long text | Yes | What was said or agreed. |
| Decisions | long text | No | The decisions taken, if any. |
| Reason for the correction | text | Yes | Why the earlier record is being corrected. |
| Participants | tick boxes | No | Who took part. |


## What the system refuses
- Organisation approval or MR appointment with a wrong password.
- Editing a communication entry in place (use a correction).
