import { assignRole, createUser, defineNumberingScheme, defineRole, GateRegistry, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { installVal, registerValGates } from "../src/validation";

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

export interface ValSetup {
  tenantId: string;
  admin: string;
  engineer: string;
  qa: string;
  outsider: string;
  gates: GateRegistry;
}

export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { install?: boolean } = {}): Promise<ValSetup> {
  const tenantId = (await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`)).rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "val_admin", name: "VAL admin", permissions: ["val.admin"] });
    await defineRole(c, { key: "validation", name: "Validation", permissions: ["val.manage", "val.execute"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["val.approve"] });
    await defineNumberingScheme(c, { key: "vp", pattern: "VP-{SEQ}", padding: 3 });
    const make = async (email: string, role: string | null) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return { admin: await make("admin@x.example", "val_admin"), engineer: await make("engineer@x.example", "validation"), qa: await make("qa@x.example", "qa"), outsider: await make("outsider@x.example", null) };
  });
  if (options.install !== false) await withTenant(app, { tenantId, userId: users.admin }, (c) => installVal(c, { scheme: "vp", reminderDays: [60, 30, 0] }));
  const gates = new GateRegistry();
  registerValGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: ValSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
