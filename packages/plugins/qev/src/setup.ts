import { appendAuditEvent, publishWorkflowDefinition, setPluginEnabled } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { QEV_AUDIT_WORKFLOW, QEV_CAPA_WORKFLOW, QEV_NC_WORKFLOW } from "./workflows";

const Settings = z.object({ ncScheme: z.string().min(1), capaScheme: z.string().min(1), effectivenessDelayDays: z.number().int().min(0).nullable() });

/**
 * Enables QEV with the numbering schemes for NCRs and CAPAs and the optional effectiveness-check delay (QEV-REQ-001;
 * Q-023: no default — without it QA sets the check date). Publishes both workflows. Needs qev.admin. Audited.
 */
export async function installQev(client: pg.ClientBase, input: z.input<typeof Settings>): Promise<void> {
  await requirePermission(client, "qev.admin");
  const s = Settings.parse(input);
  for (const scheme of [s.ncScheme, s.capaScheme]) {
    if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [scheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${scheme}"`);
  }
  await publishWorkflowDefinition(client, QEV_NC_WORKFLOW);
  await publishWorkflowDefinition(client, QEV_CAPA_WORKFLOW);
  await setPluginEnabled(client, { plugin: "qev", enabled: true });
  await client.query(
    `INSERT INTO qev.settings (tenant_id, nc_scheme, capa_scheme, effectiveness_delay_days) VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id) DO UPDATE SET nc_scheme = EXCLUDED.nc_scheme, capa_scheme = EXCLUDED.capa_scheme, effectiveness_delay_days = EXCLUDED.effectiveness_delay_days`,
    [s.ncScheme, s.capaScheme, s.effectivenessDelayDays],
  );
  await appendAuditEvent(client, { action: "qev.configured", recordType: "qev.settings", recordId: "qev", after: s });
}

const Severity = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{0,19}$/, "severity codes are upper-case, e.g. MAJOR"),
  name: z.string().trim().min(1),
  dispositionPermission: z.string().min(1),
  capaRequired: z.boolean(),
});

/** A severity class: who may disposition it and whether a CAPA is mandatory (QEV-REQ-001). Upsert, audited. */
export async function defineSeverity(client: pg.ClientBase, input: z.input<typeof Severity>): Promise<void> {
  await requirePermission(client, "qev.admin");
  const v = Severity.parse(input);
  await client.query(
    `INSERT INTO qev.severity (tenant_id, code, name, disposition_permission, capa_required) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)
     ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name, disposition_permission = EXCLUDED.disposition_permission, capa_required = EXCLUDED.capa_required`,
    [v.code, v.name, v.dispositionPermission, v.capaRequired],
  );
  await appendAuditEvent(client, { action: "qev.severity.defined", recordType: "qev.severity", recordId: v.code, after: v });
}

/** Enables internal audits: their numbering scheme and workflow (QEV-REQ-010). Needs qev.admin; QEV installed. Audited. */
export async function configureAudits(client: pg.ClientBase, input: { auditScheme: string }): Promise<void> {
  await requirePermission(client, "qev.admin");
  await qevSettings(client);
  if ((await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.auditScheme])).rowCount === 0) throw new Error(`unknown numbering scheme "${input.auditScheme}"`);
  await publishWorkflowDefinition(client, QEV_AUDIT_WORKFLOW);
  await client.query(`UPDATE qev.settings SET audit_scheme = $1`, [input.auditScheme]);
  await appendAuditEvent(client, { action: "qev.audits_configured", recordType: "qev.settings", recordId: "qev", after: input });
}

/** Internal: the tenant's QEV settings, or an error when QEV is not installed. */
export async function qevSettings(client: pg.ClientBase): Promise<{ ncScheme: string; capaScheme: string; effectivenessDelayDays: number | null }> {
  const { rows } = await client.query<{ ncScheme: string; capaScheme: string; effectivenessDelayDays: number | null }>(
    `SELECT nc_scheme AS "ncScheme", capa_scheme AS "capaScheme", effectiveness_delay_days AS "effectivenessDelayDays" FROM qev.settings`,
  );
  const s = rows[0];
  if (s === undefined) throw new Error("quality events are not installed for this tenant");
  return s;
}
