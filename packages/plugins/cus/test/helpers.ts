import { assignRole, createUser, defineNumberingScheme, defineRole, GateRegistry, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { registerCusGates } from "../src/gate";
import { defineReportType, defineScreeningQuestion, installCus } from "../src/setup";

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

export interface CusSetup {
  tenantId: string;
  admin: string;
  service: string;
  qa: string;
  ra: string;
  outsider: string;
  gates: GateRegistry;
}

/** Two screening questions; report types "mdr_serious" (15 days) and "cdsco" (30 days). */
export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { install?: boolean } = {}): Promise<CusSetup> {
  const tenantId = (await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`)).rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "cus_admin", name: "CUS admin", permissions: ["cus.admin"] });
    await defineRole(c, { key: "service", name: "Customer service", permissions: ["cus.complaint.log"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["cus.complaint.investigate", "cus.complaint.close"] });
    await defineRole(c, { key: "ra", name: "Regulatory affairs", permissions: ["cus.reportability.decide", "cus.report.submit"] });
    await defineNumberingScheme(c, { key: "cmp", pattern: "CMP-{SEQ}", padding: 3 });
    await defineNumberingScheme(c, { key: "vig", pattern: "VIG-{SEQ}", padding: 3 });
    const make = async (email: string, role: string | null) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return { admin: await make("admin@x.example", "cus_admin"), service: await make("service@x.example", "service"), qa: await make("qa@x.example", "qa"), ra: await make("ra@x.example", "ra"), outsider: await make("outsider@x.example", null) };
  });
  if (options.install !== false) {
    await withTenant(app, { tenantId, userId: users.admin }, async (c) => {
      await installCus(c, { complaintScheme: "cmp", reportScheme: "vig" });
      await defineScreeningQuestion(c, { key: "death_injury", text: "Did it cause or could it cause death or serious injury?", position: 1 });
      await defineScreeningQuestion(c, { key: "malfunction", text: "Is it a malfunction that could recur?", position: 2 });
      await defineReportType(c, { key: "mdr_serious", jurisdiction: "EU", name: "Serious incident", deadlineDays: 15 });
      await defineReportType(c, { key: "cdsco", jurisdiction: "India", name: "Adverse event", deadlineDays: 30 });
    });
  }
  const gates = new GateRegistry();
  registerCusGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: CusSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
