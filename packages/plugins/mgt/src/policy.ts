import { appendAuditEvent, createNotifications, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { signedInUser } from "./people";
import { requirePermission } from "./permissions";

export interface PolicyVersion {
  version: number;
  statement: string;
  reviewDueDate: string | null;
  publishedByName: string;
  publishedAt: Date;
}

export type PublishPolicyResult = { ok: true; version: number } | { ok: false; code: "signature_rejected"; message: string };

/**
 * Publishes a new version of the quality policy with an e-signature (MGT-REQ-010) and asks every active user to
 * confirm they have read and understood it (MGT-REQ-011). Needs mgt.policy.approve. Audited.
 */
export async function publishQualityPolicy(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { statement: string; reviewDueDate?: string; credentials: Credentials },
): Promise<PublishPolicyResult> {
  const userId = await requirePermission(client, "mgt.policy.approve");
  const statement = input.statement.trim();
  if (statement === "") throw new Error("the policy statement is empty");
  if (input.reviewDueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.reviewDueDate)) throw new Error("dates are YYYY-MM-DD");
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('mgt.policy:' || kernel.current_tenant_id()::text))`);
  const { rows } = await client.query<{ n: number }>(`SELECT COALESCE(max(version), 0) + 1 AS n FROM mgt.policy`);
  const version = (rows as [{ n: number }])[0].n;
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: "Quality policy approved",
    recordType: "mgt.policy",
    recordId: String(version),
    recordVersion: version,
    content: { version, statement, reviewDueDate: input.reviewDueDate ?? null },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `INSERT INTO mgt.policy (tenant_id, version, statement, review_due_date, published_by, signature_id) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)`,
    [version, statement, input.reviewDueDate ?? null, userId, signed.signatureId],
  );
  await appendAuditEvent(client, { action: "mgt.policy.published", recordType: "mgt.policy", recordId: String(version), recordVersion: version, after: { statement, reviewDueDate: input.reviewDueDate ?? null } });
  const users = await client.query<{ id: string }>(`SELECT id FROM kernel.app_user WHERE status = 'active'`);
  await createNotifications(client, {
    userIds: users.rows.map((u) => u.id),
    kind: "mgt.policy_published",
    title: `Quality policy version ${version}: please read and confirm`,
    link: "/policy",
    dedupeKey: `mgt:policy:${version}`,
  });
  return { ok: true, version };
}

/** All versions of the quality policy, newest first; the first is the current one (MGT-REQ-010). */
export async function qualityPolicyVersions(client: pg.ClientBase): Promise<PolicyVersion[]> {
  const { rows } = await client.query<PolicyVersion>(
    `SELECT p.version, p.statement, to_char(p.review_due_date, 'YYYY-MM-DD') AS "reviewDueDate", u.display_name AS "publishedByName", p.published_at AS "publishedAt"
       FROM mgt.policy p JOIN kernel.app_user u ON u.id = p.published_by ORDER BY p.version DESC`,
  );
  return rows;
}

/** The signed-in user confirms they have read and understood the current policy version (MGT-REQ-011). Idempotent. */
export async function acknowledgePolicy(client: pg.ClientBase, input: { version: number }): Promise<void> {
  const userId = await signedInUser(client);
  const current = (await qualityPolicyVersions(client))[0];
  if (current === undefined || current.version !== input.version) throw new Error("only the current policy version can be confirmed");
  const r = await client.query(
    `INSERT INTO mgt.policy_ack (tenant_id, version, user_id) VALUES (kernel.current_tenant_id(), $1, $2) ON CONFLICT DO NOTHING`,
    [input.version, userId],
  );
  if (r.rowCount === 1) {
    await appendAuditEvent(client, { action: "mgt.policy.acknowledged", recordType: "mgt.policy", recordId: String(input.version), recordVersion: input.version });
  }
}

/** Who has and has not confirmed the current policy version (active users), by name (MGT-REQ-011). */
export async function policyAcknowledgements(client: pg.ClientBase): Promise<{ version: number; confirmed: { userId: string; name: string; at: Date }[]; pending: { userId: string; name: string }[] } | null> {
  const current = (await qualityPolicyVersions(client))[0];
  if (current === undefined) return null;
  const { rows } = await client.query<{ userId: string; name: string; at: Date | null }>(
    `SELECT u.id AS "userId", u.display_name AS name, a.acknowledged_at AS at
       FROM kernel.app_user u LEFT JOIN mgt.policy_ack a ON a.user_id = u.id AND a.version = $1
      WHERE u.status = 'active' ORDER BY u.display_name`,
    [current.version],
  );
  return {
    version: current.version,
    confirmed: rows.flatMap((r) => (r.at === null ? [] : [{ userId: r.userId, name: r.name, at: r.at }])),
    pending: rows.flatMap((r) => (r.at === null ? [{ userId: r.userId, name: r.name }] : [])),
  };
}
