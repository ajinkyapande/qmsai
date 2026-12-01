import { appendAuditEvent, publishWorkflowDefinition, setPluginEnabled } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { MGT_CHANGE_WORKFLOW } from "./workflow";

/** Enables MGT for the tenant with the numbering scheme for change numbers (e.g. RGI-CC-{SEQ}). Needs mgt.admin. */
export async function installMgt(client: pg.ClientBase, input: { numberingScheme: string }): Promise<void> {
  await requirePermission(client, "mgt.admin");
  const scheme = await client.query(`SELECT 1 FROM kernel.numbering_scheme WHERE key = $1`, [input.numberingScheme]);
  if (scheme.rowCount === 0) throw new Error(`unknown numbering scheme "${input.numberingScheme}"`);
  await publishWorkflowDefinition(client, MGT_CHANGE_WORKFLOW);
  await setPluginEnabled(client, { plugin: "mgt", enabled: true });
  await client.query(
    `INSERT INTO mgt.settings (tenant_id, numbering_scheme) VALUES (kernel.current_tenant_id(), $1)
     ON CONFLICT (tenant_id) DO UPDATE SET numbering_scheme = EXCLUDED.numbering_scheme`,
    [input.numberingScheme],
  );
  await appendAuditEvent(client, { action: "mgt.installed", recordType: "mgt.settings", recordId: "mgt", after: input });
}

const Fn = z.object({ key: z.string().regex(/^[a-z][a-z0-9_]*$/, "function keys are lower-case words"), name: z.string().trim().min(1), roleKey: z.string().min(1) });

/** An assessing function (e.g. QA, Production) and the role whose holders assess for it (MGT-REQ-001). Needs mgt.admin. */
export async function defineFunction(client: pg.ClientBase, input: z.input<typeof Fn>): Promise<void> {
  await requirePermission(client, "mgt.admin");
  const f = Fn.parse(input);
  const role = await client.query(`SELECT 1 FROM kernel.role WHERE key = $1`, [f.roleKey]);
  if (role.rowCount === 0) throw new Error(`unknown role ${f.roleKey}`);
  await client.query(
    `INSERT INTO mgt.function (tenant_id, key, name, role_key) VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name, role_key = EXCLUDED.role_key`,
    [f.key, f.name, f.roleKey],
  );
  await appendAuditEvent(client, { action: "mgt.function.defined", recordType: "mgt.function", recordId: f.key, after: f });
}

const ChangeType = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,19}$/, "type codes are upper-case, e.g. PROCESS"),
  name: z.string().trim().min(1),
  functions: z.array(z.string().min(1)).min(1, "at least one function must assess this type"),
  actionTemplate: z.array(z.object({ kind: z.enum(["document", "training", "validation", "other"]), title: z.string().trim().min(1) })),
});

/** A change type with its assessing functions and action template (MGT-REQ-001). Needs mgt.admin. Audited. */
export async function defineChangeType(client: pg.ClientBase, input: z.input<typeof ChangeType>): Promise<void> {
  await requirePermission(client, "mgt.admin");
  const t = ChangeType.parse(input);
  const known = await client.query<{ key: string }>(`SELECT key FROM mgt.function WHERE key = ANY($1)`, [t.functions]);
  const missing = t.functions.find((f) => !known.rows.some((k) => k.key === f));
  if (missing !== undefined) throw new Error(`unknown function ${missing}`);
  await client.query(
    `INSERT INTO mgt.change_type (tenant_id, code, name, functions, action_template) VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)
     ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name, functions = EXCLUDED.functions, action_template = EXCLUDED.action_template`,
    [t.code, t.name, t.functions, JSON.stringify(t.actionTemplate)],
  );
  await appendAuditEvent(client, { action: "mgt.change_type.defined", recordType: "mgt.change_type", recordId: t.code, after: t });
}
