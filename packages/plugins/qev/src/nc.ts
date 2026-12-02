import { appendAuditEvent, createNotifications, getLot, hasPermission, liftLotHold, nextNumber, placeLotHold, publishEvent, setLotStatus, startWorkflow, transition, type RefusalCode, type TransitionDeps } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { holdersOf } from "./people";
import { requirePermission } from "./permissions";
import { qevSettings } from "./setup";

const Raise = z.object({
  description: z.string().trim().min(1),
  stage: z.enum(["incoming", "in_process", "finished", "post_delivery"]),
  product: z.string().trim().min(1),
  lotRef: z.string().trim().min(1).optional(),
  quantity: z.string().trim().min(1).optional(),
  department: z.string().trim().min(1).optional(),
  severityCode: z.string().min(1),
  supplierRef: z.string().trim().min(1).optional(),
});
export type NcFields = z.input<typeof Raise>;

/** Raises a numbered nonconformance report (QEV-REQ-002) and tells QA. Needs qev.nc.raise. Audited. */
export async function raiseNc(client: pg.ClientBase, input: NcFields): Promise<{ ncId: string; number: string }> {
  const userId = await requirePermission(client, "qev.nc.raise");
  const f = Raise.parse(input);
  const settings = await qevSettings(client);
  if ((await client.query(`SELECT 1 FROM qev.severity WHERE code = $1`, [f.severityCode])).rowCount === 0) throw new Error(`unknown severity ${f.severityCode}`);
  const number = await nextNumber(client, settings.ncScheme);
  const id = (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]?.id as string;
  const wf = await startWorkflow(client, { workflowKey: "qev.nc", recordType: "qev.nc", recordId: id });
  await client.query(
    `INSERT INTO qev.nc (tenant_id, id, number, description, stage, product, lot_ref, quantity, department, severity_code, supplier_ref, raised_by, workflow_instance_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, number, f.description, f.stage, f.product, f.lotRef ?? null, f.quantity ?? null, f.department ?? null, f.severityCode, f.supplierRef ?? null, userId, wf.id],
  );
  await appendAuditEvent(client, { action: "qev.nc.raised", recordType: "qev.nc", recordId: id, after: { number, ...f } });
  // QEV-REQ-016: the lot of a nonconformance is held until the NCR is closed.
  const lot = f.lotRef === undefined ? null : await getLot(client, { lotNumber: f.lotRef });
  if (lot !== null && lot.status !== "rejected") {
    const holdId = await placeLotHold(client, { lotId: lot.lotId, source: "qev.nc", reference: number, reason: `Nonconformance ${number}: ${f.description}` });
    await client.query(`UPDATE qev.nc SET lot_hold_id = $2 WHERE id = $1`, [id, holdId]);
  }
  await createNotifications(client, { userIds: await holdersOf(client, "qev.nc.evaluate"), kind: "qev.nc_raised", title: `Nonconformance raised: ${number}`, link: `/quality/nc/${id}`, dedupeKey: `qev:nc:${id}:raised` });
  return { ncId: id, number };
}

export type NcStatus = "open" | "evaluated" | "dispositioned" | "closed" | "cancelled";
export type Disposition = "use_as_is" | "rework" | "reject" | "return_to_supplier";

export interface NcView {
  ncId: string;
  number: string;
  description: string;
  stage: "incoming" | "in_process" | "finished" | "post_delivery";
  product: string;
  lotRef: string | null;
  quantity: string | null;
  department: string | null;
  severityCode: string;
  severityName: string;
  capaRequired: boolean;
  supplierRef: string | null;
  raisedByName: string;
  status: NcStatus;
  workflowInstanceId: string;
  investigationNeeded: boolean | null;
  investigationNote: string | null;
  externalParty: string | null;
  customerNotification: string | null;
  fieldAction: string | null;
  disposition: Disposition | null;
  dispositionJustification: string | null;
  reworkProcedure: string | null;
  reworkVerification: string | null;
  reworkPassed: boolean | null;
  closedAt: Date | null;
  createdAt: Date;
  capas: { capaId: string; number: string; status: string }[];
  /** The kernel lot the NCR refers to, when registered (QEV-REQ-016). */
  lot: { lotId: string; lotNumber: string; status: "quarantine" | "released" | "rejected"; onHold: boolean } | null;
}

/** One NCR with its evaluation, disposition and linked CAPAs. Throws for an unknown id (also another tenant's). */
export async function getNc(client: pg.ClientBase, ncId: string): Promise<NcView> {
  const { rows } = await client.query<Omit<NcView, "capas" | "lot">>(
    `SELECT n.id AS "ncId", n.number, n.description, n.stage, n.product, n.lot_ref AS "lotRef", n.quantity, n.department, n.severity_code AS "severityCode",
            v.name AS "severityName", v.capa_required AS "capaRequired", n.supplier_ref AS "supplierRef", u.display_name AS "raisedByName", n.status,
            n.workflow_instance_id AS "workflowInstanceId", n.investigation_needed AS "investigationNeeded", n.investigation_note AS "investigationNote",
            n.external_party AS "externalParty", n.customer_notification AS "customerNotification", n.field_action AS "fieldAction", n.disposition,
            n.disposition_justification AS "dispositionJustification", n.rework_procedure AS "reworkProcedure", n.rework_verification AS "reworkVerification",
            n.rework_passed AS "reworkPassed", n.closed_at AS "closedAt", n.created_at AS "createdAt"
       FROM qev.nc n JOIN qev.severity v ON v.tenant_id = n.tenant_id AND v.code = n.severity_code JOIN kernel.app_user u ON u.id = n.raised_by
      WHERE n.id = $1`,
    [ncId],
  );
  const n = rows[0];
  if (n === undefined) throw new Error(`unknown nonconformance ${ncId}`);
  const capas = await client.query<{ capaId: string; number: string; status: string }>(`SELECT id AS "capaId", number, status FROM qev.capa WHERE nc_id = $1 ORDER BY number`, [ncId]);
  const lot = n.lotRef === null ? null : await getLot(client, { lotNumber: n.lotRef });
  return { ...n, capas: capas.rows, lot: lot === null ? null : { lotId: lot.lotId, lotNumber: lot.lotNumber, status: lot.status, onHold: lot.holds.some((h) => h.liftedAt === null) } };
}

export type NcActionInput =
  | {
      action: "evaluate";
      investigationNeeded: boolean;
      investigationNote?: string;
      externalParty?: string;
      customerNotification?: string;
      fieldAction?: string;
    }
  | { action: "disposition"; disposition: Disposition; justification?: string; regulatoryConfirmed?: boolean; reworkProcedure?: string }
  | { action: "close" }
  | { action: "cancel"; reason: string };

export type NcActionResult = { ok: true; status: NcStatus } | { ok: false; code: RefusalCode | "invalid"; message: string };

const blank = (v: string | undefined) => (v ?? "").trim() === "";

/** Validates the data an NCR step needs (QEV-REQ-003, 004). Returns a refusal message or null. */
function invalid(n: NcView, i: NcActionInput): string | null {
  if (i.action === "evaluate") {
    if (!i.investigationNeeded && blank(i.investigationNote)) return "justify why no investigation is needed";
    if (n.stage === "post_delivery" && (blank(i.customerNotification) || blank(i.fieldAction))) return "a post-delivery nonconformance needs the customer-notification and field-action assessment";
  }
  if (i.action === "disposition") {
    if (i.disposition === "use_as_is" && (blank(i.justification) || i.regulatoryConfirmed !== true)) return "a concession needs a justification and confirmation that regulatory requirements are met";
    if (i.disposition === "rework" && blank(i.reworkProcedure)) return "rework needs the approved procedure (document number)";
  }
  return null;
}

/**
 * Moves an NCR through its workflow (QEV-REQ-003..005), signed: evaluate (QA), disposition (qev.nc.disposition and the
 * severity's permission), close (QA, gated: mandatory CAPA linked, rework re-verified), cancel with a reason.
 */
export async function actOnNc(
  client: pg.ClientBase,
  deps: TransitionDeps,
  input: { ncId: string; signature?: { credentials: { password: string } } } & NcActionInput,
): Promise<NcActionResult> {
  const n = await getNc(client, input.ncId);
  const bad = invalid(n, input);
  if (bad !== null) return { ok: false, code: "invalid", message: bad };
  if (input.action === "disposition") {
    const me = (await client.query<{ id: string }>(`SELECT current_setting('app.user_id') AS id`)).rows[0]?.id as string;
    const needed = (await client.query<{ p: string }>(`SELECT disposition_permission AS p FROM qev.severity WHERE code = $1`, [n.severityCode])).rows[0]?.p as string;
    if (!(await hasPermission(client, me, needed))) return { ok: false, code: "permission_denied", message: `disposition of ${n.severityName} nonconformances needs ${needed}` };
  }
  const content: Record<string, unknown> = { number: n.number, description: n.description, product: n.product, lotRef: n.lotRef, severity: n.severityCode, ...input };
  delete content.signature;
  delete content.ncId;
  const result = await transition(client, deps, {
    instanceId: n.workflowInstanceId,
    action: input.action,
    ...(input.action === "cancel" ? { reason: input.reason } : {}),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
    content,
    recordVersion: 1,
    gateContext: { ncId: n.ncId },
  });
  if (!result.ok) {
    const reasons = (result.gateResults ?? []).flatMap((g) => g.checks.filter((c) => c.outcome === "fail").map((c) => c.reason)).filter((r): r is string => Boolean(r));
    return { ok: false, code: result.code, message: reasons.length > 0 ? reasons.join("; ") : result.message };
  }
  const status = result.instance.state as NcStatus;
  if (input.action === "evaluate") {
    await client.query(
      `UPDATE qev.nc SET status = $2, investigation_needed = $3, investigation_note = $4, external_party = $5, customer_notification = $6, field_action = $7 WHERE id = $1`,
      [n.ncId, status, input.investigationNeeded, input.investigationNote?.trim() || null, input.externalParty?.trim() || null, input.customerNotification?.trim() || null, input.fieldAction?.trim() || null],
    );
  } else if (input.action === "disposition") {
    await client.query(`UPDATE qev.nc SET status = $2, disposition = $3, disposition_justification = $4, rework_procedure = $5 WHERE id = $1`, [
      n.ncId,
      status,
      input.disposition,
      input.justification?.trim() || null,
      input.reworkProcedure?.trim() || null,
    ]);
  } else {
    await client.query(`UPDATE qev.nc SET status = $2, closed_at = CASE WHEN $2 = 'closed' THEN now() END WHERE id = $1`, [n.ncId, status]);
    if (status === "closed") await publishEvent(client, { type: "qev.nc.closed", version: 1, payload: { ncId: n.ncId, number: n.number, disposition: n.disposition } });
    await releaseLotHold(client, n, status as "closed" | "cancelled");
  }
  return { ok: true, status };
}

/**
 * Lifts the NCR's lot hold when it ends (QEV-REQ-016). A closed NCR with the disposition reject or return to supplier
 * also rejects the lot; any other ending only lifts the hold, so the lot's release decision stays with production QA.
 */
async function releaseLotHold(client: pg.ClientBase, n: NcView, status: "closed" | "cancelled"): Promise<void> {
  const holdId = ((await client.query<{ lot_hold_id: string | null }>(`SELECT lot_hold_id FROM qev.nc WHERE id = $1`, [n.ncId])).rows as [{ lot_hold_id: string | null }])[0].lot_hold_id;
  if (holdId === null) return;
  const lot = n.lot as NonNullable<NcView["lot"]>; // a hold exists only for a registered lot
  if (status === "closed" && (n.disposition === "reject" || n.disposition === "return_to_supplier") && lot.status !== "rejected") {
    await setLotStatus(client, { lotId: lot.lotId, status: "rejected", reason: `Nonconformance ${n.number}: disposition ${n.disposition === "reject" ? "reject" : "return to supplier"}` });
  }
  await liftLotHold(client, { holdId, reason: status === "closed" ? `Nonconformance ${n.number} closed` : `Nonconformance ${n.number} cancelled` });
}

/** QA records the re-verification of reworked product against the original acceptance criteria (QEV-REQ-004). Audited. */
export async function recordReworkVerification(client: pg.ClientBase, input: { ncId: string; result: string; passed: boolean }): Promise<void> {
  await requirePermission(client, "qev.nc.evaluate");
  const n = await getNc(client, input.ncId);
  if (n.status !== "dispositioned" || n.disposition !== "rework") throw new Error("only a nonconformance dispositioned for rework can be re-verified");
  if (input.result.trim() === "") throw new Error("describe the re-verification result");
  await client.query(`UPDATE qev.nc SET rework_verification = $2, rework_passed = $3 WHERE id = $1`, [n.ncId, input.result.trim(), input.passed]);
  await appendAuditEvent(client, { action: "qev.nc.rework_verified", recordType: "qev.nc", recordId: n.ncId, after: { result: input.result.trim(), passed: input.passed } });
}

export interface NcListItem {
  ncId: string;
  number: string;
  product: string;
  lotRef: string | null;
  stage: NcView["stage"];
  severityName: string;
  status: NcStatus;
  createdAt: Date;
}

/** The NCR register, newest first (QEV-REQ-009). */
export async function listNcs(client: pg.ClientBase): Promise<NcListItem[]> {
  const { rows } = await client.query<NcListItem>(
    `SELECT n.id AS "ncId", n.number, n.product, n.lot_ref AS "lotRef", n.stage, v.name AS "severityName", n.status, n.created_at AS "createdAt"
       FROM qev.nc n JOIN qev.severity v ON v.tenant_id = n.tenant_id AND v.code = n.severity_code ORDER BY n.created_at DESC, n.number DESC`,
  );
  return rows;
}
