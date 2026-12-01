import { appendAuditEvent, publishWorkflowDefinition, setPluginEnabled } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { requirePermission } from "./permissions";
import { SUP_APPROVAL_WORKFLOW } from "./workflow";

/** Enables SUP for the tenant and publishes the approval workflow. Needs sup.admin. */
export async function installSup(client: pg.ClientBase): Promise<void> {
  await requirePermission(client, "sup.admin");
  await publishWorkflowDefinition(client, SUP_APPROVAL_WORKFLOW);
  await setPluginEnabled(client, { plugin: "sup", enabled: true });
  await appendAuditEvent(client, { action: "sup.installed", recordType: "sup.settings", recordId: "sup" });
}

const SupplierClass = z.object({
  code: z.string().regex(/^[A-Z0-9][A-Z0-9_]{0,9}$/, "class codes are short upper-case codes, e.g. A"),
  name: z.string().trim().min(1),
  agreementRequired: z.boolean(),
  evaluationIntervalMonths: z.number().int().min(1).nullable(),
  agreementReviewMonths: z.number().int().min(1).nullable(),
});

/** A supplier class and its controls (SUP-REQ-001; values are the tenant's answer to Q-004). Upsert, audited. */
export async function defineSupplierClass(client: pg.ClientBase, input: z.input<typeof SupplierClass>): Promise<void> {
  await requirePermission(client, "sup.admin");
  const c = SupplierClass.parse(input);
  await client.query(
    `INSERT INTO sup.supplier_class (tenant_id, code, name, agreement_required, evaluation_interval_months, agreement_review_months)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4, $5)
     ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name, agreement_required = EXCLUDED.agreement_required,
       evaluation_interval_months = EXCLUDED.evaluation_interval_months, agreement_review_months = EXCLUDED.agreement_review_months`,
    [c.code, c.name, c.agreementRequired, c.evaluationIntervalMonths, c.agreementReviewMonths],
  );
  await appendAuditEvent(client, { action: "sup.class.defined", recordType: "sup.supplier_class", recordId: c.code, after: c });
}

const Scope = z.object({ key: z.string().regex(/^[a-z][a-z0-9_]*$/, "scope keys are lower-case words"), name: z.string().trim().min(1), outsourced: z.boolean() });

/** An approval scope: item category or outsourced process (SUP-REQ-001; 4.1.5, Q-013). Upsert, audited. */
export async function defineScope(client: pg.ClientBase, input: z.input<typeof Scope>): Promise<void> {
  await requirePermission(client, "sup.admin");
  const s = Scope.parse(input);
  await client.query(
    `INSERT INTO sup.scope (tenant_id, key, name, outsourced) VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name, outsourced = EXCLUDED.outsourced`,
    [s.key, s.name, s.outsourced],
  );
  await appendAuditEvent(client, { action: "sup.scope.defined", recordType: "sup.scope", recordId: s.key, after: s });
}

const Criterion = z.object({ key: z.string().regex(/^[a-z][a-z0-9_]*$/, "criterion keys are lower-case words"), name: z.string().trim().min(1), weight: z.number().positive() });

/** An evaluation criterion and its weight (SUP-REQ-006; Q-005). Upsert, audited. */
export async function defineCriterion(client: pg.ClientBase, input: z.input<typeof Criterion>): Promise<void> {
  await requirePermission(client, "sup.admin");
  const c = Criterion.parse(input);
  await client.query(
    `INSERT INTO sup.criterion (tenant_id, key, name, weight) VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name, weight = EXCLUDED.weight`,
    [c.key, c.name, c.weight],
  );
  await appendAuditEvent(client, { action: "sup.criterion.defined", recordType: "sup.criterion", recordId: c.key, after: c });
}

const Thresholds = z.object({ acceptableMin: z.number().min(0).max(100).nullable(), conditionalMin: z.number().min(0).max(100).nullable() });

/**
 * Optional evaluation thresholds in percent (SUP-REQ-006; Q-005): total ≥ acceptableMin → acceptable, ≥ conditionalMin
 * → conditional, else unacceptable. Without them the evaluator chooses the outcome. Audited.
 */
export async function configureEvaluation(client: pg.ClientBase, input: z.input<typeof Thresholds>): Promise<void> {
  await requirePermission(client, "sup.admin");
  const t = Thresholds.parse(input);
  if ((t.acceptableMin === null) !== (t.conditionalMin === null)) throw new Error("set both thresholds or neither");
  if (t.acceptableMin !== null && t.conditionalMin !== null && t.conditionalMin > t.acceptableMin) throw new Error("the conditional threshold must not exceed the acceptable one");
  await client.query(
    `INSERT INTO sup.evaluation_settings (tenant_id, acceptable_min, conditional_min) VALUES (kernel.current_tenant_id(), $1, $2)
     ON CONFLICT (tenant_id) DO UPDATE SET acceptable_min = EXCLUDED.acceptable_min, conditional_min = EXCLUDED.conditional_min`,
    [t.acceptableMin, t.conditionalMin],
  );
  await appendAuditEvent(client, { action: "sup.evaluation_settings.configured", recordType: "sup.evaluation_settings", recordId: "settings", after: t });
}
