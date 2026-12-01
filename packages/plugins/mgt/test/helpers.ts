import { assignRole, createUser, defineNumberingScheme, defineRole, dispatchEvents, GateRegistry, publishEvent, withTenant, type CredentialVerifier } from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { mgtSubscriber } from "../src/actions";
import { registerMgtGates } from "../src/gate";
import { defineChangeType, defineFunction, installMgt } from "../src/setup";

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
export const secret = { password: "secret" };

export interface MgtSetup {
  tenantId: string;
  admin: string;
  initiator: string;
  qa: string;
  production: string;
  qaHead: string;
  outsider: string;
  gates: GateRegistry;
}

/** Functions QA and Production; type PROCESS assessed by both with a document + training template; type FACILITY by QA only. */
export async function setupTenant(app: pg.Pool, admin: pg.Pool, options: { install?: boolean } = {}): Promise<MgtSetup> {
  const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`);
  const tenantId = rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "mgt_admin", name: "MGT admin", permissions: ["mgt.admin"] });
    await defineRole(c, { key: "initiator", name: "Initiator", permissions: ["mgt.change.raise"] });
    await defineRole(c, { key: "qa", name: "QA", permissions: ["mgt.change.assess"] });
    await defineRole(c, { key: "production", name: "Production", permissions: ["mgt.change.assess"] });
    await defineRole(c, { key: "qa_head", name: "QA Head", permissions: ["mgt.change.approve"] });
    await defineNumberingScheme(c, { key: "cc", pattern: "CC-{SEQ}", padding: 3 });
    const make = async (email: string, roles: string[]) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      for (const r of roles) await assignRole(c, { userId: id, roleKey: r, reason: "setup" });
      return id;
    };
    return {
      admin: await make("admin@x.example", ["mgt_admin"]),
      initiator: await make("initiator@x.example", ["initiator"]),
      qa: await make("qa@x.example", ["qa"]),
      production: await make("production@x.example", ["production"]),
      qaHead: await make("qahead@x.example", ["qa_head"]),
      outsider: await make("outsider@x.example", []),
    };
  });
  if (options.install !== false) {
    await withTenant(app, { tenantId, userId: users.admin }, async (c) => {
      await installMgt(c, { numberingScheme: "cc" });
      await defineFunction(c, { key: "qa", name: "Quality Assurance", roleKey: "qa" });
      await defineFunction(c, { key: "production", name: "Production", roleKey: "production" });
      await defineChangeType(c, {
        code: "PROCESS",
        name: "Process change",
        functions: ["qa", "production"],
        actionTemplate: [
          { kind: "document", title: "Revise affected SOPs" },
          { kind: "training", title: "Train operators" },
        ],
      });
      await defineChangeType(c, { code: "FACILITY", name: "Facility change", functions: ["qa"], actionTemplate: [] });
    });
  }
  const gates = new GateRegistry();
  registerMgtGates(gates);
  return { tenantId, gates, ...users };
}

export const as = <T,>(app: pg.Pool, s: MgtSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);

export const request = {
  typeCode: "PROCESS",
  title: "Change sealing temperature",
  description: "Raise pouch sealing temperature from 160 to 170 °C.",
  reason: "Seal strength below specification on new film lot.",
  impacted: ["Pouch sealing", "7.5.6"],
  riskAssessment: "Low: validated range covers 170 °C.",
  targetDate: "2027-01-31",
  resources: "Production engineer, 2 days",
};

/** Publishes a DOC event the way DOC does (MGT never imports DOC) and delivers it. */
export async function docEffective(app: pg.Pool, s: MgtSetup, docNumber: string, revisionNo = 1) {
  await withTenant(app, { tenantId: s.tenantId }, (c) =>
    publishEvent(c, { type: "doc.revision.effective", version: 1, payload: { docNumber, revisionNo, effectiveDate: "2027-01-15", revisionId: "00000000-0000-0000-0000-000000000001" } }),
  );
  return dispatchEvents(app, s.tenantId, [mgtSubscriber]);
}
