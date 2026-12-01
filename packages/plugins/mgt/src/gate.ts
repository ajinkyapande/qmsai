import type { GateRegistry } from "@qms/kernel";
import { registerReviewGates } from "./review";

/**
 * MGT's own interlocks (MGT-REQ-004, 007), checked by the change workflow: approval needs every required assessment;
 * closure needs every action done or cancelled. Mandatory: always evaluated.
 */
export function registerMgtGates(gates: GateRegistry): void {
  gates.register("mgt.change.disposition", {
    id: "mgt.assessments_complete",
    plugin: "mgt",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ missing: string[] }>(
        `SELECT array(SELECT fk FROM unnest(c.functions) fk WHERE NOT EXISTS (SELECT 1 FROM mgt.assessment a WHERE a.change_id = c.id AND a.function_key = fk) ORDER BY fk) AS missing
           FROM mgt.change c WHERE c.id = $1`,
        [String(context.changeId)],
      );
      const missing = rows[0]?.missing ?? ["(unknown change)"];
      return missing.length === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `impact assessment missing: ${missing.join(", ")}` };
    },
  });
  gates.register("mgt.change.closure", {
    id: "mgt.actions_finished",
    plugin: "mgt",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM mgt.action WHERE change_id = $1 AND status = 'open'`, [String(context.changeId)]);
      const open = (rows as [{ n: number }])[0].n;
      return open === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `${open} action(s) still open` };
    },
  });
  registerReviewGates(gates);
}
