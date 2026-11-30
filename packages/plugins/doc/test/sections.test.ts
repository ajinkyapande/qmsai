import { withTenant } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { createDocument, getRevision } from "../src/documents";
import { linkWarnings, saveSection, setRevisionLinks } from "../src/sections";
import { adminPool, appPool, setupTenant, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

async function draft(s: DocSetup, typeCode = "SOP") {
  return withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
    createDocument(c, typeCode === "SOP" ? { typeCode, title: "Vendor Evaluation", department: "SCM" } : { typeCode, title: "Quality Manual" }),
  );
}

const save = (s: DocSetup, input: Parameters<typeof saveSection>[1], userId = s.author) =>
  withTenant(app, { tenantId: s.tenantId, userId }, (c) => saveSection(c, input));

describe('@req("DOC-REQ-010") structured sections from the template', () => {
  it("stores content per template section and checks its type", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    expect(await save(s, { revisionId: d.revisionId, sectionKey: "purpose", content: "To evaluate vendors.", expectedLockVersion: 1 })).toBe(2);
    expect(await save(s, { revisionId: d.revisionId, sectionKey: "annexures", content: ["F01 Vendor Evaluation Report"], expectedLockVersion: 2 })).toBe(3);
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, d.revisionId));
    expect(rev.sections).toEqual({
      purpose: { content: "To evaluate vendors.", notApplicable: false },
      annexures: { content: ["F01 Vendor Evaluation Report"], notApplicable: false },
    });
    for (const [sectionKey, content, error] of [
      ["purpose", ["not", "text"], /purpose: expected text/],
      ["annexures", "not a list", /annexures: expected a list of text/],
      ["procedure", "not steps", /procedure: expected numbered steps/],
      ["nonsense", "x", /unknown section "nonsense"/],
    ] as const) {
      await expect(save(s, { revisionId: d.revisionId, sectionKey, content, expectedLockVersion: 3 })).rejects.toThrow(error);
    }
  });

  it("refuses sections for file-based documents and edits by users who are not authors", async () => {
    const s = await setupTenant(app, admin);
    const qm = await draft(s, "QM");
    await expect(save(s, { revisionId: qm.revisionId, sectionKey: "purpose", content: "x", expectedLockVersion: 1 })).rejects.toThrow(/file-based/);
    const d = await draft(s);
    await expect(
      save(s, { revisionId: d.revisionId, sectionKey: "purpose", content: "x", expectedLockVersion: 1 }, s.checker),
    ).rejects.toThrow(/permission denied: doc.revision.author/);
  });
});

describe('@req("DOC-REQ-011") "Not applicable" is explicit', () => {
  it("allows NA only where the template allows it, and needs content or NA", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    expect(await save(s, { revisionId: d.revisionId, sectionKey: "material", notApplicable: true, expectedLockVersion: 1 })).toBe(2);
    await expect(save(s, { revisionId: d.revisionId, sectionKey: "purpose", notApplicable: true, expectedLockVersion: 2 })).rejects.toThrow(
      /"purpose" cannot be marked not applicable/,
    );
    await expect(save(s, { revisionId: d.revisionId, sectionKey: "scope", expectedLockVersion: 2 })).rejects.toThrow(/content or not applicable/);
    // Replacing NA with content later is allowed.
    expect(await save(s, { revisionId: d.revisionId, sectionKey: "material", content: ["Medical grade paper"], expectedLockVersion: 2 })).toBe(3);
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, d.revisionId));
    expect(rev.sections.material).toEqual({ content: ["Medical grade paper"], notApplicable: false });
  });
});

describe('@req("DOC-REQ-012") stable procedure step numbers', () => {
  it("keeps step numbers and rejects duplicates or malformed numbers", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    const steps = [
      { number: "7.1.1", text: "Verify invoice against PO." },
      { number: "7.1.2", text: "Check COA." },
    ];
    await save(s, { revisionId: d.revisionId, sectionKey: "procedure", content: steps, expectedLockVersion: 1 });
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, d.revisionId));
    expect(rev.sections.procedure?.content).toEqual(steps);
    // SCM-006 numbers 7.1.3 twice (D1B N-14): the system refuses that.
    await expect(
      save(s, { revisionId: d.revisionId, sectionKey: "procedure", content: [steps[0], { ...steps[1], number: "7.1.1" }], expectedLockVersion: 2 }),
    ).rejects.toThrow(/duplicate step number 7.1.1/);
    await expect(
      save(s, { revisionId: d.revisionId, sectionKey: "procedure", content: [{ number: "7.a", text: "x" }], expectedLockVersion: 2 }),
    ).rejects.toThrow(/procedure: expected numbered steps/);
  });
});

describe('@req("DOC-REQ-014") one draft, safe concurrent edits', () => {
  it("rejects a save based on an old version", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    await save(s, { revisionId: d.revisionId, sectionKey: "purpose", content: "first", expectedLockVersion: 1 });
    await expect(save(s, { revisionId: d.revisionId, sectionKey: "purpose", content: "second", expectedLockVersion: 1 })).rejects.toThrow(
      /changed by someone else/,
    );
  });

  it("only allows editing while the revision is a draft, also at database level", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    await admin.query(`UPDATE doc.revision SET status = 'in_review' WHERE id = $1`, [d.revisionId]);
    await expect(save(s, { revisionId: d.revisionId, sectionKey: "purpose", content: "x", expectedLockVersion: 1 })).rejects.toThrow(
      /only a draft can be edited/,
    );
    await expect(
      admin.query(`INSERT INTO doc.section_content (tenant_id, revision_id, section_key, content) VALUES ($1, $2, 'purpose', '"x"')`, [
        s.tenantId,
        d.revisionId,
      ]),
    ).rejects.toThrow(/only a draft revision can be edited/);
  });
});

describe('@req("DOC-REQ-015") links to other documents', () => {
  it("stores annexure/reference links, replaces them as a set, and warns about withdrawn targets", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    const target = await draft(s);
    const other = await draft(s);
    await withTenant(app, { tenantId: s.tenantId, userId: s.author }, async (c) => {
      await setRevisionLinks(c, { revisionId: d.revisionId, links: [{ type: "reference", targetDocumentId: other.documentId }] });
      await setRevisionLinks(c, {
        revisionId: d.revisionId,
        links: [
          { type: "annexure", targetDocumentId: target.documentId },
          { type: "cross_reference", targetDocumentId: other.documentId },
        ],
      });
    });
    const rev = await withTenant(app, { tenantId: s.tenantId }, (c) => getRevision(c, d.revisionId));
    expect(rev.links).toEqual([
      { type: "annexure", targetDocumentId: target.documentId, targetDocNumber: target.docNumber },
      { type: "cross_reference", targetDocumentId: other.documentId, targetDocNumber: other.docNumber },
    ]);
    expect(await withTenant(app, { tenantId: s.tenantId }, (c) => linkWarnings(c, d.revisionId))).toEqual([]);
    await admin.query(`UPDATE doc.document SET status = 'withdrawn' WHERE id = $1`, [target.documentId]);
    expect(await withTenant(app, { tenantId: s.tenantId }, (c) => linkWarnings(c, d.revisionId))).toEqual([
      `annexure ${target.docNumber} is withdrawn`,
    ]);
  });

  it("refuses links to documents that do not exist and link changes outside a draft", async () => {
    const s = await setupTenant(app, admin);
    const d = await draft(s);
    await expect(
      withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) =>
        setRevisionLinks(c, { revisionId: d.revisionId, links: [{ type: "reference", targetDocumentId: "88888888-8888-4888-8888-888888888888" }] }),
      ),
    ).rejects.toThrow(/foreign key/);
    await admin.query(`UPDATE doc.revision SET status = 'in_review' WHERE id = $1`, [d.revisionId]);
    await expect(
      withTenant(app, { tenantId: s.tenantId, userId: s.author }, (c) => setRevisionLinks(c, { revisionId: d.revisionId, links: [] })),
    ).rejects.toThrow(/only a draft can be edited/);
  });
});
