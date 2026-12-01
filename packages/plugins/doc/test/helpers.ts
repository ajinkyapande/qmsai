import {
  assignRole,
  createUser,
  defineNumberingScheme,
  defineRole,
  GateRegistry,
  withTenant,
  type CredentialVerifier,
} from "@qms/kernel";
import pg from "pg";
import { afterAll, inject } from "vitest";
import { installDoc } from "../src/install";
import { configurePeriodicReview } from "../src/periodic-review";
import { defineDocTemplate, defineDocumentType, type TemplateSection } from "../src/types";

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
export const signature = { credentials: { password: "secret" } };

/** RGI SOP template RGI-SOP-QA-001-F01-00 (D1B §4.1): tenant configuration, used here as a test fixture. */
export const RGI_SOP_SECTIONS: TemplateSection[] = [
  { key: "purpose", number: "1", heading: "Purpose", contentType: "text", required: true, allowNa: false },
  { key: "scope", number: "2", heading: "Scope", contentType: "text", required: true, allowNa: false },
  { key: "definition", number: "3", heading: "Definition", contentType: "list", required: true, allowNa: true },
  { key: "health_safety", number: "4", heading: "Health & Safety", contentType: "text", required: true, allowNa: true },
  { key: "responsibility", number: "5", heading: "Responsibility", contentType: "text", required: true, allowNa: false },
  { key: "material", number: "6", heading: "Material", contentType: "list", required: true, allowNa: true },
  { key: "procedure", number: "7", heading: "Procedure", contentType: "procedure", required: true, allowNa: false },
  { key: "calibrations", number: "8", heading: "Calibrations", contentType: "text", required: true, allowNa: true },
  { key: "process_map", number: "9", heading: "Process map or flow chart", contentType: "text", required: true, allowNa: true },
  { key: "reference", number: "10", heading: "Reference", contentType: "list", required: true, allowNa: true },
  { key: "cross_reference", number: "11", heading: "Cross reference", contentType: "list", required: true, allowNa: true },
  { key: "annexures", number: "12", heading: "Annexures", contentType: "list", required: true, allowNa: true },
  { key: "abbreviations", number: "13", heading: "Abbreviations", contentType: "list", required: false, allowNa: true },
];

export interface DocSetup {
  tenantId: string;
  author: string;
  checker: string;
  approver: string;
  docAdmin: string;
  reviewer: string;
  outsider: string;
  gates: GateRegistry;
}

export async function setupTenant(
  app: pg.Pool,
  admin: pg.Pool,
  options: { periodicNoChangeRequiresTraining?: boolean; periodicReview?: Parameters<typeof configurePeriodicReview>[1] | null } = {},
): Promise<DocSetup> {
  const { rows } = await admin.query<{ id: string }>(`INSERT INTO platform.tenant (name) VALUES (gen_random_uuid()::text) RETURNING id`);
  const tenantId = rows[0]!.id;
  const users = await withTenant(app, { tenantId }, async (c) => {
    await defineRole(c, { key: "author", name: "Author", permissions: ["doc.document.create", "doc.revision.author"] });
    await defineRole(c, { key: "checker", name: "Checker", permissions: ["doc.revision.check", "doc.revision.view_superseded"] });
    await defineRole(c, { key: "approver", name: "Approver", permissions: ["doc.revision.approve"] });
    await defineRole(c, { key: "doc_admin", name: "Document controller", permissions: ["doc.admin"] });
    await defineRole(c, { key: "reviewer", name: "Periodic reviewer", permissions: ["doc.revision.review"] });
    const make = async (email: string, role?: string) => {
      const id = await createUser(c, { email, displayName: email });
      if (role) await assignRole(c, { userId: id, roleKey: role, reason: "setup" });
      return id;
    };
    return {
      author: await make("author@x.example", "author"),
      checker: await make("checker@x.example", "checker"),
      approver: await make("approver@x.example", "approver"),
      docAdmin: await make("controller@x.example", "doc_admin"),
      reviewer: await make("reviewer@x.example", "reviewer"),
      outsider: await make("outsider@x.example"),
    };
  });
  await withTenant(app, { tenantId, userId: users.docAdmin }, async (c) => {
    await installDoc(c, { periodicNoChangeRequiresTraining: options.periodicNoChangeRequiresTraining ?? true });
    // null = leave periodic review unconfigured (to test the refusal).
    if (options.periodicReview !== null) {
      await configurePeriodicReview(c, options.periodicReview ?? { noChangeMode: "new_revision", reminderDays: [30, 15, 0] });
    }
    await defineNumberingScheme(c, { key: "sop", pattern: "RGI-SOP-{DEPT}-{SEQ}", padding: 3 });
    await defineNumberingScheme(c, { key: "qm", pattern: "RGI-QM-{SEQ}", padding: 3 });
    await defineDocTemplate(c, { key: "rgi_sop", sections: RGI_SOP_SECTIONS });
    await defineDocumentType(c, {
      code: "SOP",
      name: "Standard Operating Procedure",
      numberingScheme: "sop",
      usesDepartment: true,
      authoringMode: "structured",
      templateKey: "rgi_sop",
      reviewIntervalMonths: 24,
      reviewOffsetDays: 1,
    });
    await defineDocumentType(c, {
      code: "QM",
      name: "Quality Manual",
      numberingScheme: "qm",
      usesDepartment: false,
      authoringMode: "file",
      reviewIntervalMonths: 24,
    });
  });
  return { tenantId, gates: new GateRegistry(), ...users };
}

/** Fills every required section of a structured draft so it can be submitted. */
export const completeSections: Record<string, { content?: unknown; notApplicable?: boolean }> = {
  purpose: { content: "To lay down the procedure for vendor evaluation." },
  scope: { content: "Supply chain at the manufacturing site." },
  definition: { notApplicable: true },
  health_safety: { notApplicable: true },
  responsibility: { content: "Executive SCM: evaluation. Sr Executive SCM: accountable." },
  material: { notApplicable: true },
  procedure: {
    content: [
      { number: "7.1.1", text: "Identify performance parameters for the vendor." },
      { number: "7.1.2", text: "Review QC reports for at least three supplies." },
    ],
  },
  calibrations: { notApplicable: true },
  process_map: { notApplicable: true },
  reference: { notApplicable: true },
  cross_reference: { notApplicable: true },
  annexures: { content: ["RGI-SOP-SCM-007-F01-00 Vendor Evaluation Report"] },
};

/** Today in the database clock (YYYY-MM-DD), plus an optional number of days. */
export async function dbDate(pool: pg.Pool, plusDays = 0): Promise<string> {
  const { rows } = await pool.query<{ d: string }>(`SELECT to_char(current_date + $1::int, 'YYYY-MM-DD') AS d`, [plusDays]);
  return rows[0]!.d;
}
