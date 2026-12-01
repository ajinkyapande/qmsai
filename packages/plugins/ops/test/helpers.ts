import { assignRole, createUser, defineNumberingScheme, defineRole, GateRegistry, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { defineProduct, defineRoute, installOps, registerOpsGates } from "../src/ops";

const pools: pg.Pool[] = [];
afterAll(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end()));
});
export const adminPool = () => {
  const p = new pg.Pool({ connectionString: inject("adminUrl") });
  pools.push(p);
  return p;
};
export const appPool = () => {
  const p = new pg.Pool({ connectionString: inject("appUrl"), max: 10 });
  pools.push(p);
  return p;
};
export const verifier: CredentialVerifier = { verify: async (_u, c) => ({ ok: c.password === "secret", method: "password" }) };
export const secret = { password: "secret" };

export interface OpsSetup {
  tenantId: string;
  admin: string;
  planner: string;
  operator: string;
  qa: string;
  warehouse: string;
  outsider: string;
  gates: GateRegistry;
}

/** Product POUCH with route v1: sealing (temperature 165–175 °C, equipment required) and a seal-strength check (≥ 1.5 N). */
export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { install?: boolean } = {}): Promise<OpsSetup> {
  const tenantId = (await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`)).rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "ops_admin", name: "OPS admin", permissions: ["ops.admin"] });
    await defineRole(c, { key: "planner", name: "Planner", permissions: ["ops.batch.open"] });
    await defineRole(c, { key: "operator", name: "Operator", permissions: ["ops.batch.record"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["ops.deviation.resolve", "ops.release"] });
    await defineRole(c, { key: "warehouse", name: "Warehouse", permissions: ["ops.dispatch"] });
    await defineNumberingScheme(c, { key: "lot", pattern: "L{SEQ}", padding: 4 });
    const make = async (email: string, role: string | null) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return {
      admin: await make("admin@x.example", "ops_admin"),
      planner: await make("planner@x.example", "planner"),
      operator: await make("operator@x.example", "operator"),
      qa: await make("qa@x.example", "qa"),
      warehouse: await make("warehouse@x.example", "warehouse"),
      outsider: await make("outsider@x.example", null),
    };
  });
  if (options.install !== false) {
    await withTenant(app, { tenantId, userId: users.admin }, async (c) => {
      await installOps(c, { scheme: "lot" });
      await defineProduct(c, { code: "POUCH", name: "Sterilization pouch 100x200" });
      await defineRoute(c, {
        productCode: "POUCH",
        steps: [
          { key: "sealing", name: "Sealing", kind: "operation", parameters: [{ name: "Temperature", unit: "°C", min: 165, max: 175 }], equipmentRequired: true, validatedItem: "RGI-VP-001" },
          { key: "seal_check", name: "Seal strength check", kind: "check", parameters: [{ name: "Seal strength", unit: "N", min: 1.5, max: null }] },
        ],
      });
    });
  }
  const gates = new GateRegistry();
  registerOpsGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: OpsSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
