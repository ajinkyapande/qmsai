import { assignRole, createUser, defineNumberingScheme, defineRole, GateRegistry, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { installEqp, registerEqpGates } from "../src/equipment";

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

export interface EqpSetup {
  tenantId: string;
  admin: string;
  engineer: string;
  metrology: string;
  maintenance: string;
  qa: string;
  outsider: string;
  monitor: string;
  gates: GateRegistry;
}

export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { install?: boolean } = {}): Promise<EqpSetup> {
  const tenantId = (await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`)).rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "eqp_admin", name: "EQP admin", permissions: ["eqp.admin"] });
    await defineRole(c, { key: "engineer", name: "Engineering", permissions: ["eqp.equipment.manage"] });
    await defineRole(c, { key: "metrology", name: "Metrology", permissions: ["eqp.calibrate"] });
    await defineRole(c, { key: "maintenance", name: "Maintenance", permissions: ["eqp.maintain"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["eqp.impact.assess", "eqp.excursion.disposition"] });
    await defineRole(c, { key: "monitor", name: "Monitoring", permissions: ["eqp.monitor"] });
    await defineNumberingScheme(c, { key: "eq", pattern: "EQ-{SEQ}", padding: 3 });
    const make = async (email: string, role: string | null) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return {
      admin: await make("admin@x.example", "eqp_admin"),
      engineer: await make("engineer@x.example", "engineer"),
      metrology: await make("metrology@x.example", "metrology"),
      maintenance: await make("maintenance@x.example", "maintenance"),
      qa: await make("qa@x.example", "qa"),
      outsider: await make("outsider@x.example", null),
      monitor: await make("monitor@x.example", "monitor"),
    };
  });
  if (options.install !== false) await withTenant(app, { tenantId, userId: users.admin }, (c) => installEqp(c, { scheme: "eq", reminderDays: [30, 15, 0] }));
  const gates = new GateRegistry();
  registerEqpGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: EqpSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
