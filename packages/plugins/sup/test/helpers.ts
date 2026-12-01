import { assignRole, createUser, defineRole, GateRegistry, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { registerSupGates } from "../src/gate";
import { defineCriterion, defineScope, defineSupplierClass, installSup } from "../src/setup";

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
export const signature = { credentials: secret };

export interface SupSetup {
  tenantId: string;
  admin: string;
  scm: string;
  qa: string;
  evaluator: string;
  outsider: string;
  gates: GateRegistry;
}

/** Class A (agreement required, evaluation 12 months, review 12 months) and C (neither); scopes film and eto (outsourced). */
export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { configure?: boolean } = {}): Promise<SupSetup> {
  const tenantId = (await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`)).rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "sup_admin", name: "SUP admin", permissions: ["sup.admin"] });
    await defineRole(c, { key: "scm", name: "SCM", permissions: ["sup.supplier.manage"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["sup.supplier.approve"] });
    await defineRole(c, { key: "evaluator", name: "Evaluator", permissions: ["sup.evaluate"] });
    const make = async (email: string, role: string | null) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return { admin: await make("admin@x.example", "sup_admin"), scm: await make("scm@x.example", "scm"), qa: await make("qa@x.example", "qa"), evaluator: await make("eval@x.example", "evaluator"), outsider: await make("outsider@x.example", null) };
  });
  if (options.configure !== false) {
    await withTenant(app, { tenantId, userId: users.admin }, async (c) => {
      await installSup(c);
      await defineSupplierClass(c, { code: "A", name: "Critical", agreementRequired: true, evaluationIntervalMonths: 12, agreementReviewMonths: 12 });
      await defineSupplierClass(c, { code: "C", name: "Low risk", agreementRequired: false, evaluationIntervalMonths: null, agreementReviewMonths: null });
      await defineScope(c, { key: "film", name: "Medical-grade film", outsourced: false });
      await defineScope(c, { key: "eto", name: "EtO sterilization", outsourced: true });
      await defineCriterion(c, { key: "quality", name: "Quality", weight: 70 });
      await defineCriterion(c, { key: "delivery", name: "Delivery", weight: 30 });
    });
  }
  const gates = new GateRegistry();
  registerSupGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: SupSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
