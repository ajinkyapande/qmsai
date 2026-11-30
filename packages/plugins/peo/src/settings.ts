import { appendAuditEvent, setPluginEnabled } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";

const Settings = z
  .object({
    assignOn: z.enum(["approved", "effective"]),
    effectivityRequiresTraining: z.boolean(),
    passMarkPercent: z.number().int().min(1).max(100),
    maxAttempts: z.number().int().min(1).nullable(),
    dueDays: z.number().int().min(1),
    reminderDays: z.array(z.number().int().min(0)),
  })
  .refine((s) => !(s.effectivityRequiresTraining && s.assignOn === "effective"), {
    message: "training required before effectivity needs assignOn 'approved' (otherwise nobody could ever be trained in time)",
  });

export type TrainingSettings = z.infer<typeof Settings>;

/** Enables PEO for the tenant (PEO-REQ-050). Needs peo.admin. */
export async function installPeo(client: pg.ClientBase): Promise<void> {
  await requirePermission(client, "peo.admin");
  await setPluginEnabled(client, { plugin: "peo", enabled: true });
}

/** Sets the tenant's training rules (PEO-REQ-001; Q-001, Q-040). Needs peo.admin. Audited. */
export async function configureTraining(client: pg.ClientBase, input: TrainingSettings): Promise<void> {
  await requirePermission(client, "peo.admin");
  const s = Settings.parse(input);
  await client.query(
    `INSERT INTO peo.settings (tenant_id, assign_on, effectivity_requires_training, pass_mark_percent, max_attempts, due_days, reminder_days)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id) DO UPDATE SET assign_on = EXCLUDED.assign_on,
       effectivity_requires_training = EXCLUDED.effectivity_requires_training, pass_mark_percent = EXCLUDED.pass_mark_percent,
       max_attempts = EXCLUDED.max_attempts, due_days = EXCLUDED.due_days, reminder_days = EXCLUDED.reminder_days`,
    [s.assignOn, s.effectivityRequiresTraining, s.passMarkPercent, s.maxAttempts, s.dueDays, s.reminderDays],
  );
  await appendAuditEvent(client, { action: "peo.settings.configured", recordType: "peo.settings", recordId: "training", after: s });
}

/** The tenant's training rules, or null while not configured. */
export async function trainingSettings(client: pg.ClientBase): Promise<TrainingSettings | null> {
  const { rows } = await client.query<{
    assign_on: TrainingSettings["assignOn"];
    effectivity_requires_training: boolean;
    pass_mark_percent: number;
    max_attempts: number | null;
    due_days: number;
    reminder_days: number[];
  }>(`SELECT * FROM peo.settings`);
  const r = rows[0];
  if (r === undefined) return null;
  return {
    assignOn: r.assign_on,
    effectivityRequiresTraining: r.effectivity_requires_training,
    passMarkPercent: r.pass_mark_percent,
    maxAttempts: r.max_attempts,
    dueDays: r.due_days,
    reminderDays: r.reminder_days,
  };
}
