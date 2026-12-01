# `@qms/cus` API reference (Customer & Post-market — part 1: complaints and regulatory reporting)

Exported from `packages/plugins/cus/src/index.ts`. Functions run in a tenant transaction
([`withTenant`](kernel.md#withtenant)) as the signed-in user. Requirement IDs refer to
[docs/requirements/CUS.md](../requirements/CUS.md). A test fails if an export is missing from this page.

Jurisdictions, report types, deadlines (Q-017) and screening questions are tenant settings without defaults.

## Setup

### `cusManifest`
Validated manifest: id `cus`; permissions `cus.admin`, `cus.complaint.log`, `cus.complaint.investigate`,
`cus.complaint.close`, `cus.reportability.decide`, `cus.report.submit`; workflows `cus.complaint`, `cus.report`;
publishes `cus.complaint.closed`, `cus.report.submitted`; gate `cus.complaint.closure`.

### `CUS_COMPLAINT_WORKFLOW`
open → investigated (signed) → closed (signed, gated); cancel from open with a reason. · CUS-REQ-003, 006

### `CUS_REPORT_WORKFLOW`
draft → submitted (signed) → acknowledged → closed (signed); also submitted → closed. · CUS-REQ-005

### `installCus`
`installCus(client, { complaintScheme, reportScheme })` — needs `cus.admin`; schemes must exist. · CUS-REQ-001

### `defineScreeningQuestion`
`defineScreeningQuestion(client, { key, text, position, active? })` — needs `cus.admin`. Upsert, audited.

### `defineReportType`
`defineReportType(client, { key, jurisdiction, name, deadlineDays })` — needs `cus.admin`. Deadline counted from the
awareness date. Upsert, audited.

## Complaints

### `logComplaint`
`logComplaint(client, { channel, customer, product, lotRef?, description, occurredOn?, awareOn })` →
`{ complaintId, number }` — needs `cus.complaint.log`. Notifies QA and regulatory affairs. · CUS-REQ-002

### `getComplaint`
`getComplaint(client, complaintId): Promise<ComplaintView>` — with investigation, screening answers, decision,
response and reports.

### `actOnComplaint`
`actOnComplaint(client, { gates, verifier }, { complaintId, signature?, ...ComplaintActionInput })` — `investigate`
(`investigated`; `note` required when false; `rcaMethod` + `rootCause` when true; `externalParty?`, `capaRef?`),
`close` (gate: decision recorded, no draft report, response recorded), `cancel` (`reason`). · CUS-REQ-003, 006

### `decideReportability`
`decideReportability(client, verifier, { complaintId, answers, reportable, rationale, reportTypes?, credentials })` —
needs `cus.reportability.decide`; once per complaint; every active question answered; reportable ⇒ at least one report
type. Signed; creates a draft report per type with its due date and a reminder. Returns `{ ok, reports }`.
· CUS-REQ-004

### `recordCustomerResponse`
`recordCustomerResponse(client, { complaintId, respondedOn, summary })` — needs `cus.complaint.investigate`. Audited.

### `listComplaints`
`listComplaints(client): Promise<ComplaintListItem[]>` — newest first. · CUS-REQ-007

## Regulatory reports

### `getReport`
`getReport(client, reportId): Promise<ReportView>` — with due date, `overdue` (draft past due), submission data, FSCA.

### `listReports`
`listReports(client)` — drafts first, by due date.

### `actOnReport`
`actOnReport(client, { gates, verifier }, { reportId, signature?, ...ReportActionInput })` — `submit` (`submittedOn`,
`authorityRef`, `proof`; signed; closes the reminder; publishes `cus.report.submitted` with `late`), `acknowledge`
(`acknowledgedOn`), `close` (signed). · CUS-REQ-005

### `recordFsca`
`recordFsca(client, { reportId, fsca })` — needs `cus.report.submit`; not on closed reports. Audited.

## Lists and history

### `listMyCustomerTasks`
`listMyCustomerTasks(client, userId): Promise<CustomerTask[]>` — investigate, respond, close (QA), decide
reportability, submit report (RA), by permission. · CUS-REQ-007

### `customerHistory`
`customerHistory(client, recordId)` — audit events of a complaint or report and its workflow.

### `registerCusGates`
`registerCusGates(gates)` — registers the mandatory check for `cus.complaint.closure`.

### Types
`ComplaintActionInput`, `ComplaintActionResult`, `ComplaintFields`, `ComplaintListItem`, `ComplaintStatus`,
`ComplaintView`, `SignedResult`, `ReportActionInput`, `ReportActionResult`, `ReportStatus`, `ReportView`,
`CustomerTask` — see the source.

## Advisory notices and recall (CUS-REQ-010..014)

### `CUS_NOTICE_WORKFLOW`
draft → approved (signed) → issued (signed) → closed (signed); cancel a draft with a reason. Approve and issue need a
recipient (gate `cus.notice.recipients`); close needs every recipient acknowledged or justified (gate
`cus.notice.closure`).

### `configureNotices`
`configureNotices(client, { noticeScheme })` — needs `cus.admin`; CUS installed. Numbering and workflow for notices.

### `raiseNotice`
`raiseNotice(client, { kind: "advisory_notice" | "recall" | "field_safety_notice" | "mock_recall", reason, products, lots?, customerAction, complaintRef? })`
→ `{ noticeId, number }` — needs `cus.notice.raise`. Depends on no other module. Notifies `cus.notice.approve` holders.

### `getNotice`
`getNotice(client, noticeId): Promise<NoticeView>` — with recipients and authority notifications.

### `addRecipient`
`addRecipient(client, { noticeId, customer, contact, quantity? })` — needs `cus.notice.raise`; drafts only.

### `removeRecipient`
`removeRecipient(client, { recipientId })` — needs `cus.notice.raise`; drafts only. Audited.

### `recordAcknowledgement`
`recordAcknowledgement(client, { recipientId, acknowledgedOn?, response?, justification? })` — needs
`cus.notice.raise`; issued notices; exactly one of date or justification.

### `recordAuthorityNotification`
`recordAuthorityNotification(client, { noticeId, authority, notifiedOn, reference })` — needs `cus.notice.raise`;
approved or issued notices; append-only.

### `actOnNotice`
`actOnNotice(client, { gates, verifier }, { noticeId, action: "approve" | "issue" | "close" | "cancel", signature?, reason?, issuedOn?, effectiveness? })`
— `issue` needs `issuedOn` and publishes `cus.notice.issued`; `close` needs `effectiveness` and publishes
`cus.notice.closed`. Approvers hold `cus.notice.approve` (Q-022).

### `listNotices`
`listNotices(client): Promise<NoticeListItem[]>` — newest first, with recipients and acknowledged/justified counts.

### Notice types
`NoticeAction`, `NoticeActionResult`, `NoticeFields`, `NoticeListItem`, `NoticeStatus`, `NoticeView` — see the source.
