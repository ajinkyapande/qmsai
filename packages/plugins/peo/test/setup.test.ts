import { withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { setMatrixRule } from "../src/matrix";
import { configureTraining, installPeo, trainingSettings } from "../src/settings";
import { adminPool, appPool, as, DEFAULT_SETTINGS, setupTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

describe('@req("PEO-REQ-001") training settings', () => {
  it("stores the tenant's rules and refuses settings that could never work", async () => {
    const s = await setupTenant(app, admin, null);
    expect(await as(app, s, undefined, trainingSettings)).toBeNull();
    const settings = { ...DEFAULT_SETTINGS, maxAttempts: null, effectivityRequiresTraining: true };
    await as(app, s, s.admin, (c) => configureTraining(c, settings));
    expect(await as(app, s, undefined, trainingSettings)).toEqual(settings);
    await as(app, s, s.admin, (c) => configureTraining(c, { ...settings, passMarkPercent: 60 }));
    expect((await as(app, s, undefined, trainingSettings))?.passMarkPercent).toBe(60);
    await expect(as(app, s, s.admin, (c) => configureTraining(c, { ...settings, assignOn: "effective" }))).rejects.toThrow(/assignOn 'approved'/);
    await expect(as(app, s, s.admin, (c) => configureTraining(c, { ...settings, passMarkPercent: 0 }))).rejects.toThrow();
    const audit = await admin.query(`SELECT count(*)::int AS n FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'peo.settings.configured'`, [s.tenantId]);
    expect(audit.rows[0].n).toBe(2);
  });
});

describe('@req("PEO-REQ-002") training matrix', () => {
  it("replaces the roles of a rule, removes it with an empty list, and audits before/after", async () => {
    const s = await setupTenant(app, admin);
    await as(app, s, s.admin, (c) => setMatrixRule(c, { documentTypeCode: "SOP", department: "QC", roleKeys: ["qc", "staff"] }));
    await as(app, s, s.admin, (c) => setMatrixRule(c, { documentTypeCode: "SOP", department: "QC", roleKeys: [] }));
    const rules = await admin.query(`SELECT department, role_key FROM peo.matrix_rule WHERE tenant_id = $1 ORDER BY 1, 2`, [s.tenantId]);
    expect(rules.rows).toEqual([{ department: "*", role_key: "staff" }]);
    const audit = await admin.query(
      `SELECT before, after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'peo.matrix.changed' AND record_id = 'SOP/QC' ORDER BY seq`,
      [s.tenantId],
    );
    expect(audit.rows.map((r) => [r.before.roleKeys, r.after.roleKeys])).toEqual([
      [[], ["qc"]],
      [["qc"], ["qc", "staff"]],
      [["qc", "staff"], []],
    ]);
  });
});

describe('@req("PEO-REQ-050") permissions and isolation of settings', () => {
  it("refuses configuration without peo.admin and keeps tenants apart", async () => {
    const s = await setupTenant(app, admin);
    const other = await setupTenant(app, admin, null);
    await expect(as(app, s, s.trainer, (c) => configureTraining(c, DEFAULT_SETTINGS))).rejects.toThrow(/permission denied: peo.admin/);
    await expect(as(app, s, s.trainer, (c) => setMatrixRule(c, { documentTypeCode: "SOP", department: "*", roleKeys: [] }))).rejects.toThrow(/peo.admin/);
    await expect(as(app, s, s.trainer, installPeo)).rejects.toThrow(/peo.admin/);
    await expect(withTenant(app, { tenantId: s.tenantId }, installPeo)).rejects.toThrow(/no signed-in user/);
    expect(await as(app, other, undefined, trainingSettings)).toBeNull();
    const enabled = await admin.query(`SELECT enabled FROM kernel.plugin_enablement WHERE tenant_id = $1 AND plugin = 'peo'`, [s.tenantId]);
    expect(enabled.rows).toEqual([{ enabled: true }]);
  });
});
