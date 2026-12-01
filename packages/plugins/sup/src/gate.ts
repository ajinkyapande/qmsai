import type { GateRegistry } from "@qms/kernel";

/**
 * SUP's interlock for approving or releasing a supplier for a scope (SUP-REQ-004): the supplier has a class, and if
 * the class requires a quality agreement, an effective agreement covers the scope. Mandatory.
 */
export function registerSupGates(gates: GateRegistry): void {
  gates.register("sup.approval.approve", {
    id: "sup.class_and_agreement",
    plugin: "sup",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ class_code: string | null; agreement_required: boolean | null; covered: boolean }>(
        `SELECT s.class_code, k.agreement_required,
                EXISTS (SELECT 1 FROM sup.agreement g WHERE g.supplier_id = s.id AND g.status = 'effective' AND a.scope_key = ANY(g.scope_keys)) AS covered
           FROM sup.approval a JOIN sup.supplier s ON s.id = a.supplier_id
           LEFT JOIN sup.supplier_class k ON k.tenant_id = s.tenant_id AND k.code = s.class_code
          WHERE a.id = $1`,
        [String(context.approvalId)],
      );
      const r = rows[0];
      if (r === undefined) return { outcome: "fail", reason: "unknown approval" };
      if (r.class_code === null) return { outcome: "fail", reason: "the supplier has no class yet" };
      if (r.agreement_required === true && !r.covered) return { outcome: "fail", reason: "no effective quality agreement covers this scope" };
      return { outcome: "pass" };
    },
  });
}
