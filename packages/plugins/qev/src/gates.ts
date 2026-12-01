import type { GateRegistry } from "@qms/kernel";

/** QEV's interlocks (QEV-REQ-005, 007, 008). All mandatory. */
export function registerQevGates(gates: GateRegistry): void {
  gates.register("qev.nc.closure", {
    id: "qev.nc_ready_to_close",
    plugin: "qev",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ capa_required: boolean; has_capa: boolean; disposition: string | null; rework_passed: boolean | null }>(
        `SELECT v.capa_required, EXISTS (SELECT 1 FROM qev.capa c WHERE c.nc_id = n.id AND c.status <> 'cancelled') AS has_capa, n.disposition, n.rework_passed
           FROM qev.nc n JOIN qev.severity v ON v.tenant_id = n.tenant_id AND v.code = n.severity_code WHERE n.id = $1`,
        [String(context.ncId)],
      );
      const r = rows[0];
      if (r === undefined) return { outcome: "fail", reason: "unknown nonconformance" };
      if (r.capa_required && !r.has_capa) return { outcome: "fail", reason: "this severity needs a CAPA: raise one from the nonconformance" };
      if (r.disposition === "rework" && r.rework_passed !== true) return { outcome: "fail", reason: "the rework has not passed re-verification" };
      return { outcome: "pass" };
    },
  });
  gates.register("qev.audit.closure", {
    id: "qev.audit_capas_closed",
    plugin: "qev",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM qev.audit_finding f JOIN qev.capa c ON c.id = f.capa_id WHERE f.audit_id = $1 AND c.status NOT IN ('closed', 'cancelled')`,
        [String(context.auditId)],
      );
      const open = (rows as [{ n: number }])[0].n;
      return open === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `${open} CAPA(s) from this audit are not closed yet` };
    },
  });
  gates.register("qev.capa.plan", {
    id: "qev.rca_and_actions",
    plugin: "qev",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ root_cause: string | null; actions: number }>(
        `SELECT c.root_cause, (SELECT count(*)::int FROM qev.capa_action a WHERE a.capa_id = c.id) AS actions FROM qev.capa c WHERE c.id = $1`,
        [String(context.capaId)],
      );
      const r = rows[0];
      if (r === undefined) return { outcome: "fail", reason: "unknown CAPA" };
      if (r.root_cause === null) return { outcome: "fail", reason: "record the root-cause analysis first" };
      if (r.actions === 0) return { outcome: "fail", reason: "plan at least one action" };
      return { outcome: "pass" };
    },
  });
  gates.register("qev.capa.implemented", {
    id: "qev.actions_done",
    plugin: "qev",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM qev.capa_action WHERE capa_id = $1 AND status = 'open'`, [String(context.capaId)]);
      const open = (rows as [{ n: number }])[0].n;
      return open === 0 ? { outcome: "pass" } : { outcome: "fail", reason: `${open} action(s) still open` };
    },
  });
  gates.register("qev.capa.check_due", {
    id: "qev.effectiveness_date_reached",
    plugin: "qev",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ due: string | null; reached: boolean | null }>(
        `SELECT to_char(check_due, 'YYYY-MM-DD') AS due, check_due <= current_date AS reached FROM qev.capa WHERE id = $1`,
        [String(context.capaId)],
      );
      const r = rows[0];
      return r?.reached === true ? { outcome: "pass" } : { outcome: "fail", reason: `the effectiveness check is due on ${r?.due ?? "an unknown date"}` };
    },
  });
}
