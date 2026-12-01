import { appendAuditEvent, signRecord, type CredentialVerifier, type Credentials } from "@qms/kernel";
import type pg from "pg";
import { getChange, notifyApprovers } from "./changes";
import { requirePermission } from "./permissions";

export type AssessResult = { ok: true; complete: boolean } | { ok: false; code: "not_in_assessment" | "not_required" | "already_assessed" | "not_your_function" | "signature_rejected"; message: string };

/**
 * Records a function's signed impact assessment (MGT-REQ-004): impact on the QMS and on the device / regulatory
 * status, whether an authority must be notified, comments. When every required function has assessed, the QA Heads are told.
 */
export async function assessChange(
  client: pg.ClientBase,
  verifier: CredentialVerifier,
  input: { changeId: string; functionKey: string; qmsImpact: string; deviceImpact: string; authorityNotification: boolean; comments?: string; credentials: Credentials },
): Promise<AssessResult> {
  const userId = await requirePermission(client, "mgt.change.assess");
  const c = await getChange(client, input.changeId);
  if (c.status !== "assessment") return { ok: false, code: "not_in_assessment", message: `the change is ${c.status}` };
  if (!c.functions.includes(input.functionKey)) return { ok: false, code: "not_required", message: `${input.functionKey} does not assess this change` };
  if (c.assessments.some((a) => a.functionKey === input.functionKey)) return { ok: false, code: "already_assessed", message: `${input.functionKey} has already assessed` };
  const member = await client.query(`SELECT 1 FROM mgt.function f JOIN kernel.user_role ur ON ur.role_key = f.role_key WHERE f.key = $1 AND ur.user_id = $2`, [input.functionKey, userId]);
  if (member.rowCount === 0) return { ok: false, code: "not_your_function", message: `you do not hold the role of ${input.functionKey}` };
  const qms = input.qmsImpact.trim();
  const device = input.deviceImpact.trim();
  if (qms === "" || device === "") throw new Error("describe the impact on the QMS and on the device");
  const signed = await signRecord(client, verifier, {
    credentials: input.credentials,
    meaning: `Impact assessed — ${input.functionKey}`,
    recordType: "mgt.change",
    recordId: c.changeId,
    recordVersion: 1,
    content: { number: c.number, functionKey: input.functionKey, qmsImpact: qms, deviceImpact: device, authorityNotification: input.authorityNotification },
  });
  if (!signed.ok) return { ok: false, code: "signature_rejected", message: `e-signature rejected: ${signed.reason}` };
  await client.query(
    `INSERT INTO mgt.assessment (tenant_id, change_id, function_key, assessor_user_id, qms_impact, device_impact, authority_notification, comments, signature_id)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8)`,
    [c.changeId, input.functionKey, userId, qms, device, input.authorityNotification, input.comments?.trim() || null, signed.signatureId],
  );
  await appendAuditEvent(client, {
    action: "mgt.change.assessed",
    recordType: "mgt.change",
    recordId: c.changeId,
    after: { functionKey: input.functionKey, qmsImpact: qms, deviceImpact: device, authorityNotification: input.authorityNotification },
  });
  const complete = c.functions.every((f) => f === input.functionKey || c.assessments.some((a) => a.functionKey === f));
  if (complete) await notifyApprovers(client, c, "disposition");
  return { ok: true, complete };
}
