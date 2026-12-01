import type pg from "pg";
import { z } from "zod";
import { appendAuditEvent } from "../audit/append";
import { publishEvent } from "../events/outbox";

export type LotStatus = "quarantine" | "released" | "rejected";

const actor = async (client: pg.ClientBase) =>
  ((await client.query<{ id: string | null }>(`SELECT NULLIF(current_setting('app.user_id', true), '') AS id`)).rows as [{ id: string | null }])[0].id;

const Lot = z.object({
  lotNumber: z.string().trim().min(1),
  item: z.string().trim().min(1),
  kind: z.enum(["material", "product"]),
  quantity: z.number().finite().nonnegative().optional(),
  unit: z.string().trim().min(1).optional(),
  origin: z.string().trim().min(1),
});

/** Registers a lot in quarantine (KER-REQ-210). The caller checks permissions. Audited. */
export async function registerLot(client: pg.ClientBase, input: z.input<typeof Lot>): Promise<string> {
  const l = Lot.parse(input);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO kernel.lot (tenant_id, lot_number, item, kind, quantity, unit, origin) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6) RETURNING id`,
    [l.lotNumber, l.item, l.kind, l.quantity ?? null, l.unit ?? null, l.origin],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "kernel.lot.registered", recordType: "kernel.lot", recordId: id, after: l });
  return id;
}

export interface LotView {
  lotId: string;
  lotNumber: string;
  item: string;
  kind: "material" | "product";
  quantity: number | null;
  unit: string | null;
  origin: string;
  status: LotStatus;
  holds: { holdId: string; source: string; reference: string; reason: string; placedAt: Date; liftedAt: Date | null; liftReason: string | null }[];
  history: { from: LotStatus; to: LotStatus; reason: string; changedByName: string | null; signatureId: string | null; changedAt: Date }[];
}

/** A lot by id or lot number, with holds and status history; null when unknown (KER-REQ-210). */
export async function getLot(client: pg.ClientBase, ref: { lotId?: string; lotNumber?: string }): Promise<LotView | null> {
  const { rows } = await client.query<Omit<LotView, "holds" | "history" | "quantity"> & { quantity: string | null }>(
    `SELECT id AS "lotId", lot_number AS "lotNumber", item, kind, quantity, unit, origin, status FROM kernel.lot WHERE id = $1::uuid OR lot_number = $2`,
    [ref.lotId ?? null, ref.lotNumber ?? null],
  );
  const l = rows[0];
  if (l === undefined) return null;
  const holds = await client.query<LotView["holds"][number]>(
    `SELECT id AS "holdId", source, reference, reason, placed_at AS "placedAt", lifted_at AS "liftedAt", lift_reason AS "liftReason" FROM kernel.lot_hold WHERE lot_id = $1 ORDER BY placed_at`,
    [l.lotId],
  );
  const history = await client.query<LotView["history"][number]>(
    `SELECT c.from_status AS "from", c.to_status AS "to", c.reason, u.display_name AS "changedByName", c.signature_id AS "signatureId", c.changed_at AS "changedAt"
       FROM kernel.lot_status_change c LEFT JOIN kernel.app_user u ON u.id = c.changed_by WHERE c.lot_id = $1 ORDER BY c.changed_at`,
    [l.lotId],
  );
  return { ...l, quantity: l.quantity === null ? null : Number(l.quantity), holds: holds.rows, history: history.rows };
}

async function lotOrThrow(client: pg.ClientBase, lotId: string): Promise<LotView> {
  const l = await getLot(client, { lotId });
  if (l === null) throw new Error(`unknown lot ${lotId}`);
  return l;
}

/** Places a hold on a lot from a source (e.g. qev.nc) with a reference and reason (KER-REQ-211). Audited. */
export async function placeLotHold(client: pg.ClientBase, input: { lotId: string; source: string; reference: string; reason: string }): Promise<string> {
  const l = await lotOrThrow(client, input.lotId);
  if ([input.source, input.reference, input.reason].some((v) => v.trim() === "")) throw new Error("a hold needs its source, reference and reason");
  const by = await actor(client);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO kernel.lot_hold (tenant_id, lot_id, source, reference, reason, placed_by) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5) RETURNING id`,
    [l.lotId, input.source.trim(), input.reference.trim(), input.reason.trim(), by],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "kernel.lot.hold_placed", recordType: "kernel.lot", recordId: l.lotId, reason: input.reason.trim(), after: { holdId: id, source: input.source.trim(), reference: input.reference.trim() } });
  await publishEvent(client, { type: "kernel.lot.hold_placed", version: 1, payload: { lotId: l.lotId, lotNumber: l.lotNumber, holdId: id, source: input.source.trim(), reference: input.reference.trim() } });
  return id;
}

/** Lifts a hold with a reason (KER-REQ-211). Audited. */
export async function liftLotHold(client: pg.ClientBase, input: { holdId: string; reason: string }): Promise<void> {
  if (input.reason.trim() === "") throw new Error("a reason is required to lift a hold");
  const by = await actor(client);
  const { rows } = await client.query<{ lot_id: string; lifted: boolean }>(`SELECT lot_id, lifted_at IS NOT NULL AS lifted FROM kernel.lot_hold WHERE id = $1`, [input.holdId]);
  const h = rows[0];
  if (h === undefined) throw new Error(`unknown hold ${input.holdId}`);
  if (h.lifted) throw new Error("this hold is already lifted");
  await client.query(`UPDATE kernel.lot_hold SET lifted_by = $2, lifted_at = clock_timestamp(), lift_reason = $3 WHERE id = $1`, [input.holdId, by, input.reason.trim()]);
  await appendAuditEvent(client, { action: "kernel.lot.hold_lifted", recordType: "kernel.lot", recordId: h.lot_id, reason: input.reason.trim(), after: { holdId: input.holdId } });
}

/**
 * Changes a lot's status with a reason (KER-REQ-212): release is refused while a hold is active. The acting user and,
 * when the caller signed, the signature id are kept in the append-only history. Publishes kernel.lot.status_changed.
 */
export async function setLotStatus(client: pg.ClientBase, input: { lotId: string; status: LotStatus; reason: string; signatureId?: string }): Promise<void> {
  const l = await lotOrThrow(client, input.lotId);
  if (input.reason.trim() === "") throw new Error("a reason is required to change a lot's status");
  if (input.status === l.status) throw new Error(`the lot is already ${l.status}`);
  if (input.status === "released" && l.holds.some((h) => h.liftedAt === null)) throw new Error("the lot is on hold and cannot be released");
  const by = await actor(client);
  await client.query(`UPDATE kernel.lot SET status = $2 WHERE id = $1`, [l.lotId, input.status]);
  await client.query(
    `INSERT INTO kernel.lot_status_change (tenant_id, lot_id, from_status, to_status, reason, changed_by, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)`,
    [l.lotId, l.status, input.status, input.reason.trim(), by, input.signatureId ?? null],
  );
  await appendAuditEvent(client, { action: "kernel.lot.status_changed", recordType: "kernel.lot", recordId: l.lotId, reason: input.reason.trim(), before: { status: l.status }, after: { status: input.status } });
  await publishEvent(client, { type: "kernel.lot.status_changed", version: 1, payload: { lotId: l.lotId, lotNumber: l.lotNumber, from: l.status, to: input.status } });
}

/** Whether a lot may be used or shipped: released and no active hold (KER-REQ-213). Unknown lots are not usable. */
export async function lotUsable(client: pg.ClientBase, ref: { lotId?: string; lotNumber?: string }): Promise<boolean> {
  const l = await getLot(client, ref);
  return l !== null && l.status === "released" && l.holds.every((h) => h.liftedAt !== null);
}

export interface LotListItem {
  lotId: string;
  lotNumber: string;
  item: string;
  kind: "material" | "product";
  status: LotStatus;
  activeHolds: number;
  createdAt: Date;
}

/** All lots, newest first, optionally of one status (KER-REQ-210). */
export async function listLots(client: pg.ClientBase, input: { status?: LotStatus } = {}): Promise<LotListItem[]> {
  const { rows } = await client.query<LotListItem>(
    `SELECT l.id AS "lotId", l.lot_number AS "lotNumber", l.item, l.kind, l.status, l.created_at AS "createdAt",
            (SELECT count(*)::int FROM kernel.lot_hold h WHERE h.lot_id = l.id AND h.lifted_at IS NULL) AS "activeHolds"
       FROM kernel.lot l WHERE ($1::text IS NULL OR l.status = $1) ORDER BY l.created_at DESC, l.lot_number DESC`,
    [input.status ?? null],
  );
  return rows;
}
