import type { GateRegistry } from "@qms/kernel";
import type pg from "pg";
import { requiredTrainees } from "./matrix";
import { trainingSettings } from "./settings";

/** Users who must be trained on a tracked revision but have not completed it. Null if PEO has not seen the revision. */
async function untrained(client: pg.ClientBase, revisionId: string): Promise<string[] | null> {
  const rev = await client.query<{ document_type_code: string; department: string | null }>(
    `SELECT document_type_code, department FROM peo.revision WHERE revision_id = $1`,
    [revisionId],
  );
  const r = rev.rows[0];
  if (r === undefined) return null;
  const required = await requiredTrainees(client, r.document_type_code, r.department);
  const done = await client.query<{ user_id: string }>(`SELECT user_id FROM peo.assignment WHERE revision_id = $1 AND status = 'completed'`, [revisionId]);
  const completed = new Set(done.rows.map((d) => d.user_id));
  const missing = required.filter((u) => !completed.has(u));
  if (missing.length === 0) return [];
  const names = await client.query<{ display_name: string }>(`SELECT display_name FROM kernel.app_user WHERE id = ANY($1) ORDER BY display_name`, [missing]);
  return names.rows.map((n) => n.display_name);
}

/**
 * Registers PEO's check on `doc.revision.make_effective` (PEO-REQ-030; QM p47): when the tenant requires training before
 * effectivity, the revision may become effective only once everyone the matrix names has completed training.
 */
export function registerPeoGates(gates: GateRegistry): void {
  gates.register("doc.revision.make_effective", {
    id: "peo.trained",
    plugin: "peo",
    async check(client, context) {
      const settings = await trainingSettings(client);
      if (settings === null) return { outcome: "fail", reason: "training is not configured for this tenant" };
      if (!settings.effectivityRequiresTraining || context.trainingRequired === false) return { outcome: "pass" };
      const missing = await untrained(client, String(context.revisionId));
      if (missing === null) return { outcome: "fail", reason: "training has not been assigned yet" };
      if (missing.length > 0) return { outcome: "fail", reason: `not yet trained: ${missing.join(", ")}` };
      return { outcome: "pass" };
    },
  });
}

/** TrainingStatusProvider port (PEO-REQ-030): the user's training on the document's current effective revision. */
export async function trainingStatus(
  client: pg.ClientBase,
  input: { userId: string; documentId: string },
): Promise<{ status: "trained" | "in_training" | "not_assigned" | "not_required" | "no_effective_revision"; revisionId: string | null }> {
  const rev = await client.query<{ revision_id: string; training_required: boolean }>(
    `SELECT revision_id, training_required FROM peo.revision WHERE document_id = $1 AND status = 'effective'`,
    [input.documentId],
  );
  const r = rev.rows[0];
  if (r === undefined) return { status: "no_effective_revision", revisionId: null };
  if (!r.training_required) return { status: "not_required", revisionId: r.revision_id };
  const a = await client.query<{ status: string }>(`SELECT status FROM peo.assignment WHERE revision_id = $1 AND user_id = $2`, [r.revision_id, input.userId]);
  const status = a.rows[0]?.status;
  return { status: status === "completed" ? "trained" : status === "open" ? "in_training" : "not_assigned", revisionId: r.revision_id };
}
