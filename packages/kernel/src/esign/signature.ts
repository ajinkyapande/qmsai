import type pg from "pg";
import { appendAuditEvent } from "../audit/append";
import { isActiveUser } from "../identity/users";
import { contentHash } from "./canonical";

export interface Credentials {
  password: string;
  otp?: string;
}

/** Port implemented by the authentication library: re-checks a user's credentials at signing time. */
export interface CredentialVerifier {
  verify(userId: string, credentials: Credentials): Promise<{ ok: boolean; method: string }>;
}

export interface SignInput {
  credentials: Credentials;
  meaning: string;
  reason?: string;
  recordType: string;
  recordId: string;
  recordVersion: number;
  content: unknown;
}

export type SignRejection = "no_user" | "user_inactive" | "invalid_credentials";
export type SignResult =
  | { ok: true; signatureId: string; contentHash: string }
  | { ok: false; reason: SignRejection };

/**
 * Signs a record version for the signed-in user of the transaction (KER-REQ-140..142).
 * Rejected attempts create no signature but are audited; the caller decides how to respond.
 */
export async function signRecord(client: pg.ClientBase, verifier: CredentialVerifier, input: SignInput): Promise<SignResult> {
  if (input.meaning.trim() === "") throw new Error("A signature meaning is required");
  const hash = contentHash(input.content);
  const { rows } = await client.query<{ user_id: string | null }>(
    `SELECT NULLIF(current_setting('app.user_id', true), '') AS user_id`,
  );
  const userId = (rows as [{ user_id: string | null }])[0].user_id;

  let rejection: SignRejection | undefined;
  let method = "";
  if (userId === null) {
    rejection = "no_user";
  } else if (!(await isActiveUser(client, userId))) {
    rejection = "user_inactive";
  } else {
    const verified = await verifier.verify(userId, input.credentials);
    method = verified.method;
    if (!verified.ok) rejection = "invalid_credentials";
  }

  if (rejection !== undefined) {
    await appendAuditEvent(client, {
      action: "kernel.esign.rejected",
      recordType: input.recordType,
      recordId: input.recordId,
      recordVersion: input.recordVersion,
      after: { meaning: input.meaning },
      reason: rejection,
    });
    return { ok: false, reason: rejection };
  }

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO kernel.signature (tenant_id, user_id, meaning, reason, record_type, record_id, record_version,
                                   content_hash, auth_method)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [userId, input.meaning, input.reason ?? null, input.recordType, input.recordId, input.recordVersion, hash, method],
  );
  const signatureId = (inserted.rows as [{ id: string }])[0].id;
  await appendAuditEvent(client, {
    action: "kernel.esign.signed",
    recordType: input.recordType,
    recordId: input.recordId,
    recordVersion: input.recordVersion,
    after: { signature_id: signatureId, meaning: input.meaning, content_hash: hash },
  });
  return { ok: true, signatureId, contentHash: hash };
}

/** True when the record content still has the hash that was signed (KER-REQ-144). */
export async function verifySignatureBinding(client: pg.ClientBase, signatureId: string, content: unknown): Promise<boolean> {
  const { rows } = await client.query<{ content_hash: string }>(`SELECT content_hash FROM kernel.signature WHERE id = $1`, [
    signatureId,
  ]);
  const row = rows[0];
  if (row === undefined) throw new Error(`unknown signature ${signatureId}`);
  return row.content_hash === contentHash(content);
}
