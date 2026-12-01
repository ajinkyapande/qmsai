import { appendAuditEvent, createNotifications, nextNumber, publishEvent, startWorkflow, transition, type GateRegistry, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { holdersOf } from "./people";
import { requirePermission } from "./permissions";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const Raise = z.object({
  kind: z.enum(["advisory_notice", "recall", "field_safety_notice", "mock_recall"]),
  reason: z.string().trim().min(1),
  products: z.string().trim().min(1),
  lots: z.array(z.string().trim().min(1)).default([]),
  customerAction: z.string().trim().min(1),
  complaintRef: z.string().trim().min(1).optional(),
});
export type NoticeFields = z.input<typeof Raise>;

/**
 * Raises a numbered advisory notice / recall (CUS-REQ-010). Usable at any time: it needs no other module. Holders of
 * cus.notice.approve are told. Needs cus.notice.raise. Audited.
 */
export async function raiseNotice(client: pg.ClientBase, input: NoticeFields): Promise<{ noticeId: string; number: string }> {
  const userId = await requirePermission(client, "cus.notice.raise");
  const f = Raise.parse(input);
  const scheme = (await client.query<{ s: string | null }>(`SELECT notice_scheme AS s FROM cus.settings`)).rows[0]?.s ?? null;
  if (scheme === null) throw new Error("advisory notices are not configured for this tenant");
  const number = await nextNumber(client, scheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "cus.notice", recordType: "cus.notice", recordId: id });
  await client.query(
    `INSERT INTO cus.notice (tenant_id, id, number, kind, reason, products, lots, customer_action, complaint_ref, raised_by, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, number, f.kind, f.reason, f.products, f.lots, f.customerAction, f.complaintRef ?? null, userId, wf.id],
  );
  await appendAuditEvent(client, { action: "cus.notice.raised", recordType: "cus.notice", recordId: id, after: { number, ...f } });
  await createNotifications(client, { userIds: await holdersOf(client, "cus.notice.approve"), kind: "cus.notice_raised", title: `Advisory notice / recall raised: ${number}`, link: `/notices/${id}`, dedupeKey: `cus:notice:${id}:raised` });
  return { noticeId: id, number };
}

export type NoticeStatus = "draft" | "approved" | "issued" | "closed" | "cancelled";

export interface NoticeView {
  noticeId: string;
  number: string;
  kind: "advisory_notice" | "recall" | "field_safety_notice" | "mock_recall";
  reason: string;
  products: string;
  lots: string[];
  customerAction: string;
  complaintRef: string | null;
  raisedByName: string;
  status: NoticeStatus;
  workflowInstanceId: string;
  issuedOn: string | null;
  effectiveness: string | null;
  recipients: { recipientId: string; customer: string; contact: string; quantity: string | null; acknowledgedOn: string | null; response: string | null; justification: string | null }[];
  authorities: { authority: string; notifiedOn: string; reference: string }[];
}

/** One notice with recipients and authority notifications. Throws for an unknown id (also another tenant's). */
export async function getNotice(client: pg.ClientBase, noticeId: string): Promise<NoticeView> {
  const { rows } = await client.query<Omit<NoticeView, "recipients" | "authorities">>(
    `SELECT n.id AS "noticeId", n.number, n.kind, n.reason, n.products, n.lots, n.customer_action AS "customerAction", n.complaint_ref AS "complaintRef",
            u.display_name AS "raisedByName", n.status, n.workflow_instance_id AS "workflowInstanceId", to_char(n.issued_on, 'YYYY-MM-DD') AS "issuedOn", n.effectiveness
       FROM cus.notice n JOIN kernel.app_user u ON u.id = n.raised_by WHERE n.id = $1`,
    [noticeId],
  );
  const n = rows[0];
  if (n === undefined) throw new Error(`unknown notice ${noticeId}`);
  const recipients = await client.query<NoticeView["recipients"][number]>(
    `SELECT id AS "recipientId", customer, contact, quantity, to_char(acknowledged_on, 'YYYY-MM-DD') AS "acknowledgedOn", response, justification
       FROM cus.notice_recipient WHERE notice_id = $1 ORDER BY created_at`,
    [noticeId],
  );
  const authorities = await client.query<NoticeView["authorities"][number]>(
    `SELECT authority, to_char(notified_on, 'YYYY-MM-DD') AS "notifiedOn", reference FROM cus.notice_authority WHERE notice_id = $1 ORDER BY created_at`,
    [noticeId],
  );
  return { ...n, recipients: recipients.rows, authorities: authorities.rows };
}

/** Adds a recipient to the distribution list of a draft notice (CUS-REQ-011). Needs cus.notice.raise. Audited. */
export async function addRecipient(client: pg.ClientBase, input: { noticeId: string; customer: string; contact: string; quantity?: string }): Promise<string> {
  await requirePermission(client, "cus.notice.raise");
  const n = await getNotice(client, input.noticeId);
  if (n.status !== "draft") throw new Error("recipients are added while the notice is a draft");
  if (input.customer.trim() === "" || input.contact.trim() === "") throw new Error("give the customer and a contact");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO cus.notice_recipient (tenant_id, notice_id, customer, contact, quantity) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4) RETURNING id`,
    [n.noticeId, input.customer.trim(), input.contact.trim(), input.quantity?.trim() || null],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "cus.notice.recipient_added", recordType: "cus.notice", recordId: n.noticeId, after: { recipientId: id, customer: input.customer.trim() } });
  return id;
}

/** Removes a recipient from a draft notice (CUS-REQ-011). Needs cus.notice.raise. Audited. */
export async function removeRecipient(client: pg.ClientBase, input: { recipientId: string }): Promise<void> {
  await requirePermission(client, "cus.notice.raise");
  const r = (await client.query<{ notice_id: string; customer: string }>(`SELECT notice_id, customer FROM cus.notice_recipient WHERE id = $1`, [input.recipientId])).rows[0];
  if (r === undefined) throw new Error(`unknown recipient ${input.recipientId}`);
  const n = await getNotice(client, r.notice_id);
  if (n.status !== "draft") throw new Error("recipients are removed while the notice is a draft");
  await client.query(`DELETE FROM cus.notice_recipient WHERE id = $1`, [input.recipientId]);
  await appendAuditEvent(client, { action: "cus.notice.recipient_removed", recordType: "cus.notice", recordId: n.noticeId, before: { recipientId: input.recipientId, customer: r.customer } });
}

/**
 * Records a recipient's acknowledgement (date and response) or, when none can be obtained, a justification
 * (CUS-REQ-013). Issued notices only. Needs cus.notice.raise. Audited.
 */
export async function recordAcknowledgement(client: pg.ClientBase, input: { recipientId: string; acknowledgedOn?: string; response?: string; justification?: string }): Promise<void> {
  await requirePermission(client, "cus.notice.raise");
  const r = (await client.query<{ notice_id: string }>(`SELECT notice_id FROM cus.notice_recipient WHERE id = $1`, [input.recipientId])).rows[0];
  if (r === undefined) throw new Error(`unknown recipient ${input.recipientId}`);
  const n = await getNotice(client, r.notice_id);
  if (n.status !== "issued") throw new Error("acknowledgements are recorded after the notice is issued");
  const justification = input.justification?.trim() ?? "";
  const acknowledged = input.acknowledgedOn !== undefined;
  if (acknowledged === (justification !== "")) throw new Error("give either the acknowledgement date or a justification why there is none");
  if (acknowledged) date.parse(input.acknowledgedOn);
  await client.query(`UPDATE cus.notice_recipient SET acknowledged_on = $2, response = $3, justification = $4 WHERE id = $1`, [
    input.recipientId,
    input.acknowledgedOn ?? null,
    input.response?.trim() || null,
    justification || null,
  ]);
  await appendAuditEvent(client, { action: "cus.notice.acknowledgement", recordType: "cus.notice", recordId: n.noticeId, after: { recipientId: input.recipientId, acknowledgedOn: input.acknowledgedOn ?? null, response: input.response?.trim() || null, justification: justification || null } });
}

/** Records the notification of an authority (competent authority, authorized representative) (CUS-REQ-013). Append-only. */
export async function recordAuthorityNotification(client: pg.ClientBase, input: { noticeId: string; authority: string; notifiedOn: string; reference: string }): Promise<void> {
  const userId = await requirePermission(client, "cus.notice.raise");
  const n = await getNotice(client, input.noticeId);
  if (n.status !== "approved" && n.status !== "issued") throw new Error("authorities are notified once the notice is approved");
  date.parse(input.notifiedOn);
  if (input.authority.trim() === "" || input.reference.trim() === "") throw new Error("give the authority and its reference");
  await client.query(
    `INSERT INTO cus.notice_authority (tenant_id, notice_id, authority, notified_on, reference, recorded_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)`,
    [n.noticeId, input.authority.trim(), input.notifiedOn, input.reference.trim(), userId],
  );
  await appendAuditEvent(client, { action: "cus.notice.authority_notified", recordType: "cus.notice", recordId: n.noticeId, after: { authority: input.authority.trim(), notifiedOn: input.notifiedOn, reference: input.reference.trim() } });
}

export type NoticeAction = "approve" | "issue" | "close" | "cancel";
export type NoticeActionResult = { ok: true; status: NoticeStatus } | { ok: false; code: RefusalCode | "invalid"; message: string };

/**
 * Moves a notice through its workflow (CUS-REQ-012, 014): approve (signed), issue (signed, `issuedOn`; publishes
 * cus.notice.issued), close (signed, `effectiveness`; gated: every recipient acknowledged or justified), cancel (draft).
 */
export async function actOnNotice(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { noticeId: string; action: NoticeAction; signature?: { credentials: { password: string } }; reason?: string; issuedOn?: string; effectiveness?: string },
): Promise<NoticeActionResult> {
  const n = await getNotice(client, input.noticeId);
  if (input.action === "issue" && !date.safeParse(input.issuedOn).success) return { ok: false, code: "invalid", message: "give the issue date" };
  const effectiveness = (input.effectiveness ?? "").trim();
  if (input.action === "close" && effectiveness === "") return { ok: false, code: "invalid", message: "summarise the effectiveness of the notice" };
  const result = await transition(client, deps, {
    instanceId: n.workflowInstanceId,
    action: input.action,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content: { number: n.number, kind: n.kind, reason: n.reason, products: n.products, lots: n.lots, customerAction: n.customerAction, recipients: n.recipients.map((r) => r.customer), issuedOn: input.issuedOn ?? null, effectiveness },
    recordVersion: 1,
    gateContext: { noticeId: n.noticeId },
  });
  if (!result.ok) {
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((k) => k.outcome === "fail").map((k) => k.reason)).filter((r): r is string => Boolean(r));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as NoticeStatus;
  await client.query(
    `UPDATE cus.notice SET status = $2, issued_on = COALESCE($3::date, issued_on), effectiveness = CASE WHEN $4 <> '' THEN $4 ELSE effectiveness END,
            closed_at = CASE WHEN $2 = 'closed' THEN now() END WHERE id = $1`,
    [n.noticeId, status, input.action === "issue" ? input.issuedOn : null, effectiveness],
  );
  if (status === "issued") await publishEvent(client, { type: "cus.notice.issued", version: 1, payload: { noticeId: n.noticeId, number: n.number, kind: n.kind, lots: n.lots } });
  if (status === "closed") await publishEvent(client, { type: "cus.notice.closed", version: 1, payload: { noticeId: n.noticeId, number: n.number } });
  return { ok: true, status };
}

export interface NoticeListItem {
  noticeId: string;
  number: string;
  kind: NoticeView["kind"];
  products: string;
  status: NoticeStatus;
  issuedOn: string | null;
  recipients: number;
  acknowledged: number;
}

/** The notice register with acknowledgement progress, newest first (CUS-REQ-014). */
export async function listNotices(client: pg.ClientBase): Promise<NoticeListItem[]> {
  const { rows } = await client.query<NoticeListItem>(
    `SELECT n.id AS "noticeId", n.number, n.kind, n.products, n.status, to_char(n.issued_on, 'YYYY-MM-DD') AS "issuedOn",
            (SELECT count(*)::int FROM cus.notice_recipient r WHERE r.notice_id = n.id) AS recipients,
            (SELECT count(*)::int FROM cus.notice_recipient r WHERE r.notice_id = n.id AND (r.acknowledged_on IS NOT NULL OR r.justification IS NOT NULL)) AS acknowledged
       FROM cus.notice n ORDER BY n.created_at DESC, n.number DESC`,
  );
  return rows;
}

/** The notice interlocks (CUS-REQ-012, 014): recipients before approval / issue; every recipient answered before closure. */
export function registerNoticeGates(gates: GateRegistry): void {
  gates.register("cus.notice.recipients", {
    id: "cus.notice_has_recipients",
    plugin: "cus",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM cus.notice_recipient WHERE notice_id = $1`, [String(context.noticeId)]);
      return (rows as [{ n: number }])[0].n > 0 ? { outcome: "pass" } : { outcome: "fail", reason: "add at least one recipient to the distribution list" };
    },
  });
  gates.register("cus.notice.closure", {
    id: "cus.notice_all_answered",
    plugin: "cus",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM cus.notice_recipient WHERE notice_id = $1 AND acknowledged_on IS NULL AND justification IS NULL`,
        [String(context.noticeId)],
      );
      const open = (rows as [{ n: number }])[0].n;
      return open === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `${open} recipient(s) have neither acknowledged nor been justified` };
    },
  });
}
