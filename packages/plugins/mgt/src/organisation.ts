import { appendAuditEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { signedInUser } from "./people";
import { requirePermission } from "./permissions";

const key = z.string().regex(/^[a-z][a-z0-9_]*$/, "keys are lower-case words, e.g. qa_head");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");

const Position = z.object({
  key,
  title: z.string().trim().min(1),
  department: z.string().trim().min(1).optional(),
  reportsTo: key.optional(),
  roleKeys: z.array(z.string().min(1)).default([]),
  holderIds: z.array(z.uuid()).default([]),
});
export type PositionInput = z.input<typeof Position>;

/**
 * Creates or changes a position (MGT-REQ-020): title, department, reporting line, holders and the system roles it
 * needs. Refuses unknown roles, inactive holders and reporting loops. Needs mgt.org.manage. Audited before/after.
 */
export async function definePosition(client: pg.ClientBase, input: PositionInput): Promise<void> {
  await requirePermission(client, "mgt.org.manage");
  const p = Position.parse(input);
  const roles = await client.query<{ key: string }>(`SELECT key FROM kernel.role WHERE key = ANY($1)`, [p.roleKeys]);
  const unknownRole = p.roleKeys.find((r) => !roles.rows.some((k) => k.key === r));
  if (unknownRole !== undefined) throw new Error(`unknown role ${unknownRole}`);
  const users = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = ANY($1) AND status = 'active'`, [p.holderIds]);
  if (users.rowCount !== new Set(p.holderIds).size) throw new Error("every holder must be an active user");
  // Walk up the reporting line: it must exist and never come back to this position.
  for (let at = p.reportsTo; at !== undefined; ) {
    if (at === p.key) throw new Error("the reporting line would form a loop");
    const up = await client.query<{ reports_to: string | null }>(`SELECT reports_to FROM mgt.position WHERE key = $1`, [at]);
    const row = up.rows[0];
    if (row === undefined) throw new Error(`unknown position ${at}`);
    at = row.reports_to ?? undefined;
  }
  const before = (await client.query(`SELECT title, department, reports_to, role_keys, holder_ids FROM mgt.position WHERE key = $1`, [p.key])).rows[0] ?? null;
  await client.query(
    `INSERT INTO mgt.position (tenant_id, key, title, department, reports_to, role_keys, holder_ids) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id, key) DO UPDATE SET title = EXCLUDED.title, department = EXCLUDED.department, reports_to = EXCLUDED.reports_to,
       role_keys = EXCLUDED.role_keys, holder_ids = EXCLUDED.holder_ids`,
    [p.key, p.title, p.department ?? null, p.reportsTo ?? null, p.roleKeys, [...new Set(p.holderIds)]],
  );
  await appendAuditEvent(client, { action: "mgt.position.defined", recordType: "mgt.position", recordId: p.key, before, after: p });
}

/** Creates or renames a process of the RACI matrix (MGT-REQ-021). Needs mgt.org.manage. Audited. */
export async function defineProcess(client: pg.ClientBase, input: { key: string; name: string }): Promise<void> {
  await requirePermission(client, "mgt.org.manage");
  const k = key.parse(input.key);
  const name = input.name.trim();
  if (name === "") throw new Error("the process needs a name");
  await client.query(
    `INSERT INTO mgt.process (tenant_id, key, name) VALUES (kernel.current_tenant_id(), $1, $2) ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name`,
    [k, name],
  );
  await appendAuditEvent(client, { action: "mgt.process.defined", recordType: "mgt.process", recordId: k, after: { name } });
}

/** Replaces the RACI letters of one process (MGT-REQ-021): `{ positionKey: "R" | "A" | "C" | "I" }`. Audited before/after. */
export async function setRaci(client: pg.ClientBase, input: { processKey: string; letters: Record<string, "R" | "A" | "C" | "I"> }): Promise<void> {
  await requirePermission(client, "mgt.org.manage");
  const letters = z.record(z.string(), z.enum(["R", "A", "C", "I"])).parse(input.letters);
  const proc = await client.query(`SELECT 1 FROM mgt.process WHERE key = $1`, [input.processKey]);
  if (proc.rowCount === 0) throw new Error(`unknown process ${input.processKey}`);
  const known = await client.query<{ key: string }>(`SELECT key FROM mgt.position WHERE key = ANY($1)`, [Object.keys(letters)]);
  const unknown = Object.keys(letters).find((k) => !known.rows.some((r) => r.key === k));
  if (unknown !== undefined) throw new Error(`unknown position ${unknown}`);
  const before = Object.fromEntries((await client.query<{ position_key: string; letter: string }>(`SELECT position_key, letter FROM mgt.raci WHERE process_key = $1`, [input.processKey])).rows.map((r) => [r.position_key, r.letter]));
  await client.query(`DELETE FROM mgt.raci WHERE process_key = $1`, [input.processKey]);
  for (const [positionKey, letter] of Object.entries(letters)) {
    await client.query(`INSERT INTO mgt.raci (tenant_id, process_key, position_key, letter) VALUES (kernel.current_tenant_id(), $1, $2, $3)`, [input.processKey, positionKey, letter]);
  }
  await appendAuditEvent(client, { action: "mgt.raci.set", recordType: "mgt.process", recordId: input.processKey, before, after: letters });
}

export interface PositionView {
  key: string;
  title: string;
  department: string | null;
  reportsTo: string | null;
  roleKeys: string[];
  holders: { userId: string; name: string; missingRoles: string[] }[];
}

export interface Organisation {
  positions: PositionView[];
  processes: { key: string; name: string }[];
  /** processKey → positionKey → letter */
  raci: Record<string, Record<string, "R" | "A" | "C" | "I">>;
}

/** The current org chart and RACI matrix, with holders missing a role the position needs (MGT-REQ-020, 021). */
export async function organisation(client: pg.ClientBase): Promise<Organisation> {
  const positions = await client.query<{ key: string; title: string; department: string | null; reportsTo: string | null; roleKeys: string[]; holderIds: string[] }>(
    `SELECT key, title, department, reports_to AS "reportsTo", role_keys AS "roleKeys", holder_ids AS "holderIds" FROM mgt.position ORDER BY title`,
  );
  const holders = await client.query<{ id: string; name: string; roles: string[] }>(
    `SELECT u.id, u.display_name AS name, array(SELECT ur.role_key FROM kernel.user_role ur WHERE ur.user_id = u.id) AS roles
       FROM kernel.app_user u WHERE u.id = ANY($1)`,
    [positions.rows.flatMap((p) => p.holderIds)],
  );
  const byId = new Map(holders.rows.map((h) => [h.id, h]));
  const processes = await client.query<{ key: string; name: string }>(`SELECT key, name FROM mgt.process ORDER BY name`);
  const raci: Organisation["raci"] = {};
  for (const r of (await client.query<{ process_key: string; position_key: string; letter: "R" | "A" | "C" | "I" }>(`SELECT process_key, position_key, letter FROM mgt.raci`)).rows) {
    (raci[r.process_key] ??= {})[r.position_key] = r.letter;
  }
  return {
    positions: positions.rows.map(({ holderIds, ...p }) => ({
      ...p,
      holders: holderIds.map((id) => {
        const h = byId.get(id) as { id: string; name: string; roles: string[] };
        return { userId: id, name: h.name, missingRoles: p.roleKeys.filter((r) => !h.roles.includes(r)) };
      }),
    })),
    processes: processes.rows,
    raci,
  };
}

export type SignedResult<T> = ({ ok: true } & T) | { ok: false; code: "signature_rejected"; message: string };

/** The QA Head approves the current org chart and RACI matrix as the next signed, read-only version (MGT-REQ-022). */
export async function approveOrganisation(client: pg.ClientBase, verifier: CredentialVerifier, input: { reason: string; credentials: Credentials }): Promise<SignedResult<{ version: number }>> {
  const userId = await requirePermission(client, "mgt.org.approve");
  const reason = input.reason.trim();
  if (reason === "") throw new Error("a reason is required (e.g. annual review, organisation change)");
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('mgt.org:' || kernel.current_tenant_id()::text))`);
  const version = (await client.query<{ n: number }>(`SELECT COALESCE(max(version), 0) + 1 AS n FROM mgt.org_version`)).rows[0]?.n as number;
  const snapshot = await organisation(client);
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Organisation and responsibilities approved",
    recordType: "mgt.org_version",
    recordId: String(version),
    recordVersion: version,
    content: { version, reason, snapshot },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `INSERT INTO mgt.org_version (tenant_id, version, reason, snapshot, approved_by, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)`,
    [version, reason, JSON.stringify(snapshot), userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "mgt.organisation.approved", recordType: "mgt.org_version", recordId: String(version), recordVersion: version, reason });
  return { ok: true, version };
}

export interface OrgVersion {
  version: number;
  reason: string;
  approvedByName: string;
  approvedAt: Date;
  snapshot: Organisation;
}

/** Approved organisation versions, newest first (MGT-REQ-022). */
export async function organisationVersions(client: pg.ClientBase): Promise<OrgVersion[]> {
  const { rows } = await client.query<OrgVersion>(
    `SELECT v.version, v.reason, u.display_name AS "approvedByName", v.approved_at AS "approvedAt", v.snapshot
       FROM mgt.org_version v JOIN kernel.app_user u ON u.id = v.approved_by ORDER BY v.version DESC`,
  );
  return rows;
}

/** Top management appoints the Management Representative from a start date, signed (MGT-REQ-023). */
export async function appointManagementRepresentative(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { userId: string; startDate: string; credentials: Credentials },
): Promise<SignedResult<{ appointmentId: string }>> {
  const by = await requirePermission(client, "mgt.policy.approve");
  date.parse(input.startDate);
  const user = await client.query<{ name: string }>(`SELECT display_name AS name FROM kernel.app_user WHERE id = $1 AND status = 'active'`, [input.userId]);
  const name = user.rows[0]?.name;
  if (name === undefined) throw new Error("the Management Representative must be an active user");
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Management Representative appointed",
    recordType: "mgt.mr_appointment",
    recordId: input.userId,
    recordVersion: 1,
    content: { userId: input.userId, name, startDate: input.startDate },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.mr_appointment (tenant_id, user_id, start_date, appointed_by, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4) RETURNING id`,
    [input.userId, input.startDate, by, signed.signatureId],
  );
  const appointmentId = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: "mgt.mr.appointed", recordType: "mgt.mr_appointment", recordId: appointmentId, after: { userId: input.userId, name, startDate: input.startDate } });
  return { ok: true, appointmentId };
}

export interface MrAppointment {
  appointmentId: string;
  userId: string;
  name: string;
  startDate: string;
  appointedByName: string;
  appointedAt: Date;
  current: boolean;
}

/** Appointment history, newest start first; `current` marks the latest one that has started (MGT-REQ-023). */
export async function managementRepresentatives(client: pg.ClientBase): Promise<MrAppointment[]> {
  const { rows } = await client.query<MrAppointment>(
    `SELECT a.id AS "appointmentId", a.user_id AS "userId", u.display_name AS name, to_char(a.start_date, 'YYYY-MM-DD') AS "startDate",
            b.display_name AS "appointedByName", a.appointed_at AS "appointedAt",
            a.id = (SELECT c.id FROM mgt.mr_appointment c WHERE c.start_date <= current_date ORDER BY c.start_date DESC, c.appointed_at DESC LIMIT 1) AS current
       FROM mgt.mr_appointment a JOIN kernel.app_user u ON u.id = a.user_id JOIN kernel.app_user b ON b.id = a.appointed_by
      ORDER BY a.start_date DESC, a.appointed_at DESC`,
  );
  return rows;
}

const Communication = z.object({
  occurredOn: date,
  kind: z.enum(["meeting", "notice", "other"]),
  subject: z.string().trim().min(1),
  participantIds: z.array(z.uuid()).default([]),
  summary: z.string().trim().min(1),
  decisions: z.string().trim().min(1).optional(),
  correctsId: z.uuid().optional(),
  correctionReason: z.string().trim().min(1).optional(),
});

/**
 * Records an internal communication or meeting minutes (MGT-REQ-024). Append-only: a correction is a new entry that
 * names the corrected entry and a reason. Needs mgt.comm.log. Audited.
 */
export async function recordCommunication(client: pg.ClientBase, input: z.input<typeof Communication>): Promise<string> {
  const userId = await requirePermission(client, "mgt.comm.log");
  const e = Communication.parse(input);
  if ((e.correctsId === undefined) !== (e.correctionReason === undefined)) throw new Error("a correction needs the corrected entry and a reason");
  if (e.correctsId !== undefined && (await client.query(`SELECT 1 FROM mgt.communication WHERE id = $1`, [e.correctsId])).rowCount === 0) {
    throw new Error("unknown entry to correct");
  }
  const people = await client.query(`SELECT 1 FROM kernel.app_user WHERE id = ANY($1)`, [e.participantIds]);
  if (people.rowCount !== new Set(e.participantIds).size) throw new Error("unknown participant");
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO mgt.communication (tenant_id, occurred_on, kind, subject, participants, summary, decisions, corrects_id, correction_reason, recorded_by)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [e.occurredOn, e.kind, e.subject, [...new Set(e.participantIds)], e.summary, e.decisions ?? null, e.correctsId ?? null, e.correctionReason ?? null, userId],
  );
  const id = (rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, { action: e.correctsId ? "mgt.communication.corrected" : "mgt.communication.recorded", recordType: "mgt.communication", recordId: id, after: e });
  return id;
}

export interface CommunicationEntry {
  id: string;
  occurredOn: string;
  kind: "meeting" | "notice" | "other";
  subject: string;
  participants: string[];
  summary: string;
  decisions: string | null;
  correctsId: string | null;
  correctionReason: string | null;
  recordedByName: string;
  recordedAt: Date;
  /** Id of a later entry that corrects this one, if any. */
  correctedById: string | null;
}

/** The communication log, newest first (MGT-REQ-024). Readable by every signed-in user. */
export async function listCommunications(client: pg.ClientBase): Promise<CommunicationEntry[]> {
  await signedInUser(client);
  const { rows } = await client.query<CommunicationEntry>(
    `SELECT c.id, to_char(c.occurred_on, 'YYYY-MM-DD') AS "occurredOn", c.kind, c.subject,
            array(SELECT p.display_name FROM kernel.app_user p WHERE p.id = ANY(c.participants) ORDER BY p.display_name) AS participants,
            c.summary, c.decisions, c.corrects_id AS "correctsId", c.correction_reason AS "correctionReason", u.display_name AS "recordedByName", c.recorded_at AS "recordedAt",
            (SELECT n.id FROM mgt.communication n WHERE n.corrects_id = c.id ORDER BY n.recorded_at DESC LIMIT 1) AS "correctedById"
       FROM mgt.communication c JOIN kernel.app_user u ON u.id = c.recorded_by
      ORDER BY c.occurred_on DESC, c.recorded_at DESC`,
  );
  return rows;
}
