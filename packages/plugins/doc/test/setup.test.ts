import { checkInstalledPlugins, findTenancyViolations, withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { docManifest } from "../src/plugin.manifest";
import { defineDocTemplate, defineDocumentType } from "../src/types";
import { adminPool, appPool, setupTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

describe("DOC plugin contract", () => {
  it("ships a valid manifest whose migrations follow the naming rule", () => {
    expect(docManifest).toMatchObject({ id: "doc", workflows: ["doc.revision"] });
    expect(() => checkInstalledPlugins([docManifest])).not.toThrow();
  });

  it("has only tenant tables with forced RLS and a policy in the doc schema", async () => {
    const c = await admin.connect();
    try {
      expect(await findTenancyViolations(c, ["doc"])).toEqual([]);
    } finally {
      c.release();
    }
  });
});

describe('@req("DOC-REQ-001") document types are tenant configuration', () => {
  it("lets the document controller define types; structured types need a template", async () => {
    const s = await setupTenant(app, admin);
    const { rows } = await admin.query(
      `SELECT code, numbering_scheme, uses_department, authoring_mode, template_key, review_interval_months, review_offset_days
       FROM doc.document_type WHERE tenant_id = $1 ORDER BY code`,
      [s.tenantId],
    );
    expect(rows).toEqual([
      { code: "QM", numbering_scheme: "qm", uses_department: false, authoring_mode: "file", template_key: null, review_interval_months: 24, review_offset_days: 0 },
      { code: "SOP", numbering_scheme: "sop", uses_department: true, authoring_mode: "structured", template_key: "rgi_sop", review_interval_months: 24, review_offset_days: 1 },
    ]);
    await expect(
      withTenant(app, { tenantId: s.tenantId, userId: s.docAdmin }, (c) =>
        defineDocumentType(c, { code: "WI", name: "Work Instruction", numberingScheme: "sop", usesDepartment: true, authoringMode: "structured", reviewIntervalMonths: 24 }),
      ),
    ).rejects.toThrow(/template/);
    await expect(
      withTenant(app, { tenantId: s.tenantId, userId: s.docAdmin }, (c) =>
        defineDocumentType(c, { code: "WI", name: "WI", numberingScheme: "sop", usesDepartment: true, authoringMode: "structured", templateKey: "nope", reviewIntervalMonths: 24 }),
      ),
    ).rejects.toThrow(/unknown template "nope"/);
  });

  it("needs the doc.admin permission to change types or templates", async () => {
    const s = await setupTenant(app, admin);
    await expect(
      withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
        defineDocumentType(c, { code: "WI", name: "WI", numberingScheme: "sop", usesDepartment: true, authoringMode: "file", reviewIntervalMonths: 12 }),
      ),
    ).rejects.toThrow(/permission denied: doc.admin/);
    await expect(
      withTenant(app, { tenantId: s.tenantId }, (c) => defineDocTemplate(c, { key: "t", sections: [] })),
    ).rejects.toThrow(/permission denied: doc.admin/);
  });

  it("versions templates and validates their sections", async () => {
    const s = await setupTenant(app, admin);
    const as = <T,>(fn: (c: pg.PoolClient) => Promise<T>) => withTenant(app, { tenantId: s.tenantId, userId: s.docAdmin }, fn);
    const section = { key: "purpose", number: "1", heading: "Purpose", contentType: "text" as const, required: true, allowNa: false };
    expect(await as((c) => defineDocTemplate(c, { key: "rgi_sop", sections: [section] }))).toBe(2);
    await expect(as((c) => defineDocTemplate(c, { key: "x", sections: [section, section] }))).rejects.toThrow(/duplicate section "purpose"/);
    await expect(as((c) => defineDocTemplate(c, { key: "x", sections: [] }))).rejects.toThrow(/section/);
  });
});
