import { randomUUID } from "node:crypto";
import {
  assignRole,
  createUser,
  defineRole,
  dispatchEvents,
  GateRegistry,
  publishEvent,
  withTenant,
  type CredentialVerifier,
} from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { peoSubscriber } from "../src/assign";
import { registerPeoGates } from "../src/gate";
import { setMatrixRule } from "../src/matrix";
import { configureTraining, installPeo, type TrainingSettings } from "../src/settings";

const pools: pg.Pool[] = [];
afterAll(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end()));
});

export function adminPool(): pg.Pool {
  const p = new pg.Pool({ connectionString: inject("adminUrl") });
  pools.push(p);
  return p;
}

export function appPool(max = 10): pg.Pool {
  const p = new pg.Pool({ connectionString: inject("appUrl"), max });
  pools.push(p);
  return p;
}

/** Password "secret" is correct (test double for the authentication library). */
export const verifier: CredentialVerifier = { verify: async (_u, c) => ({ ok: c.password === "secret", method: "password" }) };
export const secret = { password: "secret" };

export const DEFAULT_SETTINGS: TrainingSettings = {
  assignOn: "approved",
  effectivityRequiresTraining: false,
  passMarkPercent: 80,
  maxAttempts: 2,
  dueDays: 14,
  reminderDays: [7, 0],
};

export interface PeoSetup {
  tenantId: string;
  admin: string;
  trainer: string;
  trainer2: string;
  alice: string;
  bob: string;
  qcAnalyst: string;
  disabled: string;
  outsider: string;
  gates: GateRegistry;
}

/**
 * A tenant with PEO installed. Matrix: SOP in every department -> role "staff"; SOP in QC -> also "qc".
 * alice, bob, trainer, trainer2 and disabled hold "staff"; qcAnalyst holds only "qc"; outsider holds nothing.
 */
export async function setupTenant(app: pg.Pool, admin: pg.Pool, settings: TrainingSettings | null = DEFAULT_SETTINGS): Promise<PeoSetup> {
  const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`);
  const tenantId = rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "peo_admin", name: "Training admin", permissions: ["peo.admin"] });
    await defineRole(c, { key: "trainer", name: "Trainer", permissions: ["peo.assessment.author", "peo.training.verify"] });
    await defineRole(c, { key: "staff", name: "Staff", permissions: [] });
    await defineRole(c, { key: "qc", name: "QC", permissions: [] });
    const make = async (email: string, roles: string[]) => {
      const id = await createUser(c, { email, displayName: email.split("@")[0] as string });
      for (const role of roles) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    const disabled = await make("disabled@x.example", ["staff"]);
    await c.query(`UPDATE kernel.app_user SET status = 'disabled' WHERE id = $1`, [disabled]);
    return {
      admin: await make("admin@x.example", ["peo_admin"]),
      trainer: await make("trainer@x.example", ["trainer", "staff"]),
      trainer2: await make("trainer2@x.example", ["trainer", "staff"]),
      alice: await make("alice@x.example", ["staff"]),
      bob: await make("bob@x.example", ["staff"]),
      qcAnalyst: await make("qc@x.example", ["qc"]),
      disabled,
      outsider: await make("outsider@x.example", []),
    };
  });
  await withTenant(app, { tenantId, userId: users.admin }, async (c) => {
    await installPeo(c);
    if (settings !== null) await configureTraining(c, settings);
    await setMatrixRule(c, { documentTypeCode: "SOP", department: "*", roleKeys: ["staff"] });
    await setMatrixRule(c, { documentTypeCode: "SOP", department: "QC", roleKeys: ["qc"] });
  });
  const gates = new GateRegistry();
  registerPeoGates(gates);
  return { tenantId, gates, ...users };
}

export interface FakeRevision {
  documentId: string;
  docNumber: string;
  revisionId: string;
  revisionNo: number;
  documentTypeCode: string;
  department: string | null;
  changeType: string;
  trainingRequired: boolean;
  effectiveDate: string;
}

export function fakeRevision(overrides: Partial<FakeRevision> = {}): FakeRevision {
  return {
    documentId: randomUUID(),
    docNumber: "RGI-SOP-SCM-007",
    revisionId: randomUUID(),
    revisionNo: 0,
    documentTypeCode: "SOP",
    department: "SCM",
    changeType: "new",
    trainingRequired: true,
    effectiveDate: "2026-12-01",
    ...overrides,
  };
}

/** Publishes a DOC event the way DOC does (PEO never imports DOC) and delivers it to PEO. */
export async function docEvent(app: pg.Pool, s: PeoSetup, type: string, payload: object): Promise<void> {
  await withTenant(app, { tenantId: s.tenantId }, (c) => publishEvent(c, { type, version: 1, payload }));
  await dispatchEvents(app, s.tenantId, [peoSubscriber]);
}

export const as = <T,>(app: pg.Pool, s: PeoSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);

export async function assignmentOf(admin: pg.Pool, revisionId: string, userId: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(`SELECT id FROM peo.assignment WHERE revision_id = $1 AND user_id = $2`, [revisionId, userId]);
  return rows[0]!.id;
}
