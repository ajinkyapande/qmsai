import type pg from "pg";
import { appendAuditEvent } from "../audit/append";

/** Enables or disables a plugin for the current tenant; audited. Records are never deleted. */
export async function setPluginEnabled(client: pg.ClientBase, input: { plugin: string; enabled: boolean }): Promise<void> {
  await client.query(
    `INSERT INTO kernel.plugin_enablement (tenant_id, plugin, enabled) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT (tenant_id, plugin) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
    [input.plugin, input.enabled],
  );
  await appendAuditEvent(client, {
    action: input.enabled ? "kernel.plugin.enabled" : "kernel.plugin.disabled",
    recordType: "kernel.plugin",
    recordId: input.plugin,
  });
}
