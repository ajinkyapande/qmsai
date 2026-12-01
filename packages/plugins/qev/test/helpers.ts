import { assignRole, createUser, defineNumberingScheme, defineRole, GateRegistry, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { registerQevGates } from "../src/gates";
import { defineSeverity, installQev } from "../src/setup";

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
export const signature = { credentials: { password: "secret" } };

export interface QevSetup {
  tenantId: string;
  admin: string;
  operator: string;
  qa: string;
  head: string;
  owner: string;
  outsider: string;
  gates: GateRegistry;
}

/** MINOR (QA dispositions, no CAPA) and CRITICAL (QA Head dispositions, CAPA mandatory); delay null unless given. */
export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { delayDays?: number | null; install?: boolean } = {}): Promise<QevSetup> {
  const tenantId = (await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`)).rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "qev_admin", name: "QEV admin", permissions: ["qev.admin"] });
    await defineRole(c, { key: "operator", name: "Operator", permissions: ["qev.nc.raise"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["qev.nc.raise", "qev.nc.evaluate", "qev.nc.disposition", "qev.nc.close", "qev.capa.raise", "qev.capa.verify"] });
    await defineRole(c, { key: "head", name: "QA Head", permissions: ["qev.nc.disposition", "qev.nc.disposition.critical", "qev.capa.close"] });
    await defineRole(c, { key: "owner", name: "CAPA owner", permissions: ["qev.capa.work"] });
    await defineNumberingScheme(c, { key: "ncr", pattern: "NCR-{SEQ}", padding: 3 });
    await defineNumberingScheme(c, { key: "capa", pattern: "CAPA-{SEQ}", padding: 3 });
    const make = async (email: string, role: string | null) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return {
      admin: await make("admin@x.example", "qev_admin"),
      operator: await make("operator@x.example", "operator"),
      qa: await make("qa@x.example", "qa"),
      head: await make("head@x.example", "head"),
      owner: await make("owner@x.example", "owner"),
      outsider: await make("outsider@x.example", null),
    };
  });
  if (options.install !== false) {
    await withTenant(app, { tenantId, userId: users.admin }, async (c) => {
      await installQev(c, { ncScheme: "ncr", capaScheme: "capa", effectivenessDelayDays: options.delayDays ?? null });
      await defineSeverity(c, { code: "MINOR", name: "Minor", dispositionPermission: "qev.nc.disposition", capaRequired: false });
      await defineSeverity(c, { code: "CRITICAL", name: "Critical", dispositionPermission: "qev.nc.disposition.critical", capaRequired: true });
    });
  }
  const gates = new GateRegistry();
  registerQevGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: QevSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
