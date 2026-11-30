import type pg from "pg";

export type AbsentMode = "enforce" | "record_only" | "off";

export interface GateCheckResult {
  outcome: "pass" | "fail";
  reason?: string;
}

export interface GateCheckProvider {
  /** Unique per gate, e.g. "peo.trained". */
  id: string;
  /** Plugin providing the check; "kernel" checks are always evaluated. */
  plugin: string;
  /** Mandatory checks are evaluated even when their plugin is not enabled. */
  mandatory?: boolean;
  check(client: pg.ClientBase, context: Record<string, unknown>): Promise<GateCheckResult>;
}

export interface GateCheckRecord {
  provider: string;
  outcome: "pass" | "fail" | "not_evaluated";
  reason: string | null;
}

export interface GateResult {
  gate: string;
  outcome: "pass" | "fail";
  checks: GateCheckRecord[];
  evaluationId: string;
}

async function runCheck(
  client: pg.ClientBase,
  provider: GateCheckProvider,
  context: Record<string, unknown>,
): Promise<GateCheckRecord> {
  try {
    const result = await provider.check(client, context);
    return { provider: provider.id, outcome: result.outcome, reason: result.reason ?? null };
  } catch (error) {
    // KER-REQ-133: an error never lets a gate pass.
    return { provider: provider.id, outcome: "fail", reason: `check error: ${(error as Error).message}` };
  }
}

/** Interlock registry (KER-REQ-130..134). Plugins register checks; callers evaluate gates by name. */
export class GateRegistry {
  private readonly providers = new Map<string, GateCheckProvider[]>();

  register(gate: string, provider: GateCheckProvider): void {
    const list = this.providers.get(gate) ?? [];
    if (list.some((p) => p.id === provider.id)) {
      throw new Error(`check ${provider.id} is already registered for gate ${gate}`);
    }
    list.push(provider);
    this.providers.set(gate, list);
  }

  /** Evaluates a gate for the current tenant and stores the evaluation. Must run inside withTenant. */
  async evaluate(client: pg.ClientBase, gate: string, context: Record<string, unknown>): Promise<GateResult> {
    const enabled = new Set(
      (await client.query<{ plugin: string }>(`SELECT plugin FROM kernel.plugin_enablement WHERE enabled`)).rows.map(
        (r) => r.plugin,
      ),
    );
    enabled.add("kernel");
    const modes = new Map(
      (
        await client.query<{ provider: string; absent_mode: AbsentMode }>(
          `SELECT provider, absent_mode FROM kernel.gate_setting WHERE gate = $1`,
          [gate],
        )
      ).rows.map((r) => [r.provider, r.absent_mode]),
    );

    const checks: GateCheckRecord[] = [];
    for (const provider of this.providers.get(gate) ?? []) {
      if (provider.mandatory === true || enabled.has(provider.plugin)) {
        checks.push(await runCheck(client, provider, context));
        continue;
      }
      const mode = modes.get(provider.id) ?? "record_only";
      if (mode === "enforce") {
        checks.push({ provider: provider.id, outcome: "fail", reason: `plugin ${provider.plugin} is not enabled: cannot verify` });
      } else if (mode === "record_only") {
        checks.push({ provider: provider.id, outcome: "not_evaluated", reason: `plugin ${provider.plugin} is not enabled` });
      }
    }

    const outcome = checks.some((c) => c.outcome === "fail") ? "fail" : "pass";
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO kernel.gate_evaluation (tenant_id, gate, context, outcome, checks, actor_user_id)
       VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, NULLIF(current_setting('app.user_id', true), '')::uuid)
       RETURNING id`,
      [gate, JSON.stringify(context), outcome, JSON.stringify(checks)],
    );
    return { gate, outcome, checks, evaluationId: (rows as [{ id: string }])[0].id };
  }
}

/** Sets what happens to a check when its plugin is not enabled for the current tenant (KER-REQ-131). */
export async function setGateAbsentMode(
  client: pg.ClientBase,
  input: { gate: string; provider: string; mode: AbsentMode },
): Promise<void> {
  await client.query(
    `INSERT INTO kernel.gate_setting (tenant_id, gate, provider, absent_mode) VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id, gate, provider) DO UPDATE SET absent_mode = EXCLUDED.absent_mode`,
    [input.gate, input.provider, input.mode],
  );
}
