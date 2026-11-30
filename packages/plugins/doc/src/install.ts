import { publishWorkflowDefinition, setPluginEnabled } from "@qms/kernel";
import type pg from "pg";
import { requirePermission } from "./permissions";
import { DOC_REVISION_WORKFLOW } from "./workflow";

/**
 * Enables DOC for the current tenant: publishes the revision workflow and stores DOC settings.
 * `periodicNoChangeRequiresTraining` has no default: it is an open question for each tenant (Q-036).
 */
export async function installDoc(client: pg.ClientBase, settings: { periodicNoChangeRequiresTraining: boolean }): Promise<void> {
  await requirePermission(client, "doc.admin");
  await publishWorkflowDefinition(client, DOC_REVISION_WORKFLOW);
  await setPluginEnabled(client, { plugin: "doc", enabled: true });
  await client.query(
    `INSERT INTO doc.settings (tenant_id, periodic_no_change_requires_training) VALUES (kernel.current_tenant_id(), $1)
     ON CONFLICT (tenant_id) DO UPDATE SET periodic_no_change_requires_training = EXCLUDED.periodic_no_change_requires_training`,
    [settings.periodicNoChangeRequiresTraining],
  );
}
