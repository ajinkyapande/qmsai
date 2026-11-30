import { describe, expect, it } from "vitest";
import { createFormRecord, correctFormRecord, readFormRecord, type ControlledTemplateProvider } from "../src/forms/records";
import { parseFormSchema, validateFormData, type FormSchemaInput } from "../src/forms/schema";
import { assignRole, createUser, defineRole } from "../src/identity/users";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

/** Inspection of Goods Received (SCM-006-F01), with the fields D1B §4.2 says are missing added. */
const inspection: FormSchemaInput = {
  fields: [
    { key: "supplier", label: "Supplier", type: "text", required: true, maxLength: 120 },
    { key: "po_number", label: "PO number", type: "text", required: true },
    { key: "quantity", label: "Quantity received", type: "number", required: true, min: 1, integer: true },
    { key: "received_on", label: "Date of receipt", type: "date", required: true },
    { key: "packaging_ok", label: "Packaging condition OK", type: "boolean", required: true },
    { key: "decision", label: "Decision", type: "select", options: ["accept", "reject", "hold"], required: true },
    { key: "remarks", label: "Other observations", type: "textarea" },
    { key: "inspector_health_note", label: "Health note", type: "textarea", classification: "health" },
  ],
};
const good = {
  supplier: "Mangal Steri-care",
  po_number: "PO-2026-001",
  quantity: 40,
  received_on: "2026-11-30",
  packaging_ok: true,
  decision: "accept",
  inspector_health_note: "Glove allergy",
};

describe('@req("KER-REQ-190") form schemas', () => {
  it("rejects duplicate keys, choices without options, bad limits and bad keys", () => {
    const f = (field: object) => ({ fields: [field] }) as FormSchemaInput;
    expect(() => parseFormSchema({ fields: [inspection.fields[0]!, inspection.fields[0]!] })).toThrow(/duplicate field "supplier"/);
    expect(() => parseFormSchema(f({ key: "d", label: "D", type: "select", options: [] }))).toThrow(/options/);
    expect(() => parseFormSchema(f({ key: "d", label: "D", type: "select" }))).toThrow(/options/);
    expect(() => parseFormSchema(f({ key: "n", label: "N", type: "number", min: 5, max: 1 }))).toThrow(/min/);
    expect(() => parseFormSchema(f({ key: "Bad Key", label: "B", type: "text" }))).toThrow(/key/);
    expect(parseFormSchema(inspection).fields).toHaveLength(8);
  });
});

describe('@req("KER-REQ-191") data validation', () => {
  const schema = parseFormSchema(inspection);
  it("accepts valid data and treats empty optional fields as absent", () => {
    expect(validateFormData(schema, { ...good, remarks: "" })).toEqual({ ok: true, data: { ...good, remarks: "" } });
  });

  it("reports every problem at once", () => {
    const result = validateFormData(schema, {
      supplier: "x".repeat(121),
      quantity: 2.5,
      received_on: "2026-02-30",
      packaging_ok: "yes",
      decision: "maybe",
      remarks: 12,
      extra: 1,
    });
    expect(result).toEqual({
      ok: false,
      errors: [
        "supplier: longer than 120 characters",
        "po_number: required",
        "quantity: must be a whole number",
        "received_on: must be a valid date (YYYY-MM-DD)",
        "packaging_ok: must be yes or no",
        "decision: must be one of accept, reject, hold",
        "remarks: must be text",
        "extra: unknown field",
      ],
    });
  });

  it("checks number limits and types", () => {
    const n = parseFormSchema({ fields: [{ key: "n", label: "N", type: "number", min: 1, max: 10 }] });
    expect(validateFormData(n, { n: 0 })).toEqual({ ok: false, errors: ["n: must be at least 1"] });
    expect(validateFormData(n, { n: 11 })).toEqual({ ok: false, errors: ["n: must be at most 10"] });
    expect(validateFormData(n, { n: "5" })).toEqual({ ok: false, errors: ["n: must be a number"] });
    expect(validateFormData(n, { n: null })).toEqual({ ok: true, data: { n: null } });
    expect(validateFormData(n, { n: 2.5 })).toEqual({ ok: true, data: { n: 2.5 } });
    const plain = parseFormSchema({ fields: [{ key: "p", label: "P", type: "number" }] });
    expect(validateFormData(plain, { p: -1_000_000 })).toEqual({ ok: true, data: { p: -1_000_000 } });
    const d = parseFormSchema({ fields: [{ key: "d", label: "D", type: "date" }] });
    for (const bad of [20261130, "30/11/2026", "2026-13-45"]) {
      expect(validateFormData(d, { d: bad })).toEqual({ ok: false, errors: ["d: must be a valid date (YYYY-MM-DD)"] });
    }
  });
});

function provider(controlled = true): ControlledTemplateProvider & { version: number } {
  const p = {
    version: 1,
    getEffectiveTemplate: async (_c: unknown, formNumber: string) =>
      formNumber === "RGI-SOP-SCM-006-F01" ? { formNumber, version: p.version, schema: inspection, controlled } : null,
  };
  return p;
}

async function tenantWithUsers() {
  const tenantId = await createTenant(admin);
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "hr", name: "HR", permissions: ["kernel.health_data.view"] });
    const clerk = await createUser(c, { email: "clerk@x.example", displayName: "Clerk" });
    const nurse = await createUser(c, { email: "nurse@x.example", displayName: "Nurse" });
    await assignRole(c, { userId: nurse, roleKey: "hr", reason: "x" });
    return { clerk, nurse };
  });
  return { tenantId, ...users };
}

describe('@req("KER-REQ-192") records reference the controlled template', () => {
  it("stores form number, template version, controlled flag and data; audits creation", async () => {
    const t = await tenantWithUsers();
    const result = await withTenant(app, { tenantId: t.tenantId, userId: t.clerk }, (c) =>
      createFormRecord(c, provider(), { formNumber: "RGI-SOP-SCM-006-F01", recordType: "sup.receipt", recordId: "grpo-1", data: good }),
    );
    if (!result.ok) throw new Error("expected success");
    const { rows } = await admin.query(`SELECT * FROM kernel.form_record WHERE id = $1`, [result.formRecordId]);
    expect(rows[0]).toMatchObject({
      form_number: "RGI-SOP-SCM-006-F01",
      template_version: 1,
      controlled: true,
      version: 1,
      data: good,
      record_type: "sup.receipt",
      record_id: "grpo-1",
      created_by: t.clerk,
    });
    const audit = await admin.query(`SELECT 1 FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.form_record.created'`, [t.tenantId]);
    expect(audit.rows).toHaveLength(1);
  });

  it("marks records made on an uncontrolled template, returns validation errors, and fails without a template", async () => {
    const t = await tenantWithUsers();
    const r = await withTenant(app, { tenantId: t.tenantId }, (c) =>
      createFormRecord(c, provider(false), { formNumber: "RGI-SOP-SCM-006-F01", recordType: "x", recordId: "1", data: good }),
    );
    if (!r.ok) throw new Error("expected success");
    expect((await admin.query(`SELECT controlled FROM kernel.form_record WHERE id = $1`, [r.formRecordId])).rows[0]).toEqual({ controlled: false });
    expect(
      await withTenant(app, { tenantId: t.tenantId }, (c) =>
        createFormRecord(c, provider(), { formNumber: "RGI-SOP-SCM-006-F01", recordType: "x", recordId: "2", data: {} }),
      ),
    ).toMatchObject({ ok: false, errors: expect.arrayContaining(["supplier: required"]) });
    await expect(
      withTenant(app, { tenantId: t.tenantId }, (c) =>
        createFormRecord(c, provider(), { formNumber: "NOPE", recordType: "x", recordId: "3", data: {} }),
      ),
    ).rejects.toThrow(/no effective template for form NOPE/);
  });
});

describe('@req("KER-REQ-193") corrections create new versions', () => {
  it("keeps every version, needs a reason, validates against the original template version", async () => {
    const t = await tenantWithUsers();
    const p = provider();
    const created = await withTenant(app, { tenantId: t.tenantId, userId: t.clerk }, (c) =>
      createFormRecord(c, p, { formNumber: "RGI-SOP-SCM-006-F01", recordType: "sup.receipt", recordId: "grpo-1", data: good }),
    );
    if (!created.ok) throw new Error("expected success");
    p.version = 2; // the template moved on; the correction still uses version 1's schema
    const id = created.formRecordId;
    const correct = (data: Record<string, unknown>, reason: string) =>
      withTenant(app, { tenantId: t.tenantId, userId: t.clerk }, (c) => correctFormRecord(c, { formRecordId: id, data, reason }));
    await expect(correct({ ...good, quantity: 39 }, " ")).rejects.toThrow(/reason/);
    expect(await correct({ ...good, quantity: -1 }, "typo")).toMatchObject({ ok: false, errors: ["quantity: must be at least 1"] });
    expect(await correct({ ...good, quantity: 39 }, "Recounted: 39 cartons")).toEqual({ ok: true, formRecordId: id, version: 2 });
    const { rows } = await admin.query(
      `SELECT version, template_version, data->>'quantity' AS qty, reason FROM kernel.form_record WHERE id = $1 ORDER BY version`,
      [id],
    );
    expect(rows).toEqual([
      { version: 1, template_version: 1, qty: "40", reason: null },
      { version: 2, template_version: 1, qty: "39", reason: "Recounted: 39 cartons" },
    ]);
    await expect(
      withTenant(app, { tenantId: t.tenantId }, (c) => c.query(`UPDATE kernel.form_record SET data = '{}'`)),
    ).rejects.toThrow(/permission denied/);
    await expect(admin.query(`UPDATE kernel.form_record SET data = '{}' WHERE id = $1`, [id])).rejects.toThrow(/append-only/);
    await expect(
      withTenant(app, { tenantId: t.tenantId }, (c) =>
        correctFormRecord(c, { formRecordId: "66666666-6666-4666-8666-666666666666", data: good, reason: "x" }),
      ),
    ).rejects.toThrow(/unknown form record/);
  });
});

describe('@req("KER-REQ-194") health information is masked', () => {
  it("masks health fields unless the reader may view health data; reads any version", async () => {
    const t = await tenantWithUsers();
    const created = await withTenant(app, { tenantId: t.tenantId, userId: t.clerk }, (c) =>
      createFormRecord(c, provider(), { formNumber: "RGI-SOP-SCM-006-F01", recordType: "x", recordId: "1", data: good }),
    );
    if (!created.ok) throw new Error("expected success");
    const read = (userId?: string, version?: number) =>
      withTenant(app, userId ? { tenantId: t.tenantId, userId } : { tenantId: t.tenantId }, (c) =>
        readFormRecord(c, created.formRecordId, version === undefined ? {} : { version }),
      );
    expect(await read(t.clerk)).toMatchObject({ version: 1, data: { ...good, inspector_health_note: "***" }, masked: ["inspector_health_note"] });
    expect(await read(undefined)).toMatchObject({ masked: ["inspector_health_note"] });
    expect(await read(t.nurse, 1)).toMatchObject({ data: good, masked: [], formNumber: "RGI-SOP-SCM-006-F01", controlled: true });
    await expect(read(t.nurse, 7)).rejects.toThrow(/unknown form record/);
  });

  it("does not mask a health field that has no value", async () => {
    const t = await tenantWithUsers();
    const { inspector_health_note: _n, ...noHealth } = good;
    const created = await withTenant(app, { tenantId: t.tenantId }, (c) =>
      createFormRecord(c, provider(), { formNumber: "RGI-SOP-SCM-006-F01", recordType: "x", recordId: "1", data: noHealth }),
    );
    if (!created.ok) throw new Error("expected success");
    expect(await withTenant(app, { tenantId: t.tenantId }, (c) => readFormRecord(c, created.formRecordId))).toMatchObject({
      data: noHealth,
      masked: [],
    });
  });
});
