import { withTenant } from "@qms/kernel";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { actOnRevision, type RevisionActionInput } from "../src/actions";
import { compareRevisions, diffLines, searchDocuments } from "../src/search";
import { createDocument, startRevision } from "../src/documents";
import { saveSection } from "../src/sections";
import { adminPool, appPool, completeSections, dbDate, setupTenant, signature, verifier, type DocSetup } from "./helpers";

const admin = adminPool();
const app = appPool();
const as = <T,>(s: DocSetup, userId: string | undefined, fn: (c: pg.PoolClient) => Promise<T>) =>
  withTenant(app, userId ? { tenantId: s.tenantId, userId } : { tenantId: s.tenantId }, fn);
const act = (s: DocSetup, userId: string, input: RevisionActionInput) => as(s, userId, (c) => actOnRevision(c, { gates: s.gates, verifier }, input));

async function fill(s: DocSetup, revisionId: string, overrides: Record<string, unknown> = {}) {
  let lock = (await admin.query<{ lock_version: number }>(`SELECT lock_version FROM doc.revision WHERE id = $1`, [revisionId])).rows[0]!.lock_version;
  for (const [sectionKey, v] of Object.entries({ ...completeSections, ...Object.fromEntries(Object.entries(overrides).map(([k, c]) => [k, { content: c }])) })) {
    lock = await as(s, s.author, (c) => saveSection(c, { revisionId, sectionKey, ...(v as object), expectedLockVersion: lock }));
  }
}

async function effective(s: DocSetup, title: string, procedure: string) {
  const d = await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title, department: "QA" }));
  await fill(s, d.revisionId, { procedure: [{ number: "7.1.1", text: procedure }] });
  await approve(s, d.revisionId);
  return d;
}

async function approve(s: DocSetup, revisionId: string) {
  await act(s, s.author, { revisionId, action: "submit", signature });
  await act(s, s.checker, { revisionId, action: "check", signature });
  await act(s, s.approver, { revisionId, action: "approve", signature, effectiveDate: await dbDate(admin) });
}

describe('@req("DOC-REQ-091") full-text search over effective documents', () => {
  it("finds effective documents by title, number and section text, never drafts or other tenants", async () => {
    const s = await setupTenant(app, admin);
    const gowning = await effective(s, "Cleanroom Gowning", "Put on the sterile coverall before entering the cleanroom.");
    const pest = await effective(s, "Pest Control Monitoring", "Check the rodent bait stations every week.");
    await as(s, s.author, (c) => createDocument(c, { typeCode: "SOP", title: "Cleanroom Draft Only", department: "QA" }));
    const search = (q: string) => as(s, s.outsider, (c) => searchDocuments(c, q));
    expect((await search("cleanroom")).map((r) => r.docNumber)).toEqual([gowning.docNumber]);
    const byText = await search("rodent bait");
    expect(byText.map((r) => [r.docNumber, r.title, r.revisionNo])).toEqual([[pest.docNumber, "Pest Control Monitoring", 0]]);
    expect(byText[0]?.snippet).toMatch(/\[rodent\] \[bait\]/);
    expect((await search(pest.docNumber)).map((r) => r.revisionId)).toEqual([pest.revisionId]);
    expect(await search("   ")).toEqual([]);
    expect(await search("nonexistentword")).toEqual([]);
    const other = await setupTenant(app, admin);
    expect(await as(other, other.outsider, (c) => searchDocuments(c, "cleanroom"))).toEqual([]);
  });
});

describe('@req("DOC-REQ-025") compare two revisions section by section', () => {
  it("shows which sections changed with a line diff, and refuses different documents or revisions the user may not open", async () => {
    const s = await setupTenant(app, admin);
    const d = await effective(s, "Vendor Evaluation", "Review QC reports for three supplies.");
    const next = await as(s, s.author, (c) => startRevision(c, { documentId: d.documentId, changeType: "substantive", reason: "Two supplies" }));
    await fill(s, next.revisionId, { procedure: [{ number: "7.1.1", text: "Review QC reports for two supplies." }, { number: "7.1.2", text: "Record the result." }], definition: ["NC: nonconformance"], abbreviations: ["QC: quality control"] });
    const cmp = await as(s, s.checker, (c) => compareRevisions(c, d.revisionId, next.revisionId));
    expect(cmp.from).toMatchObject({ revisionNo: 0 });
    expect(cmp.to).toMatchObject({ revisionNo: 1 });
    const byKey = Object.fromEntries(cmp.sections.map((x) => [x.key, x]));
    expect(byKey.purpose?.change).toBe("unchanged");
    expect(byKey.definition).toMatchObject({ change: "changed", before: "Not applicable", after: "NC: nonconformance" });
    expect(byKey.procedure?.change).toBe("changed");
    expect(byKey.procedure?.diff).toEqual([
      { op: "del", text: "7.1.1 Review QC reports for three supplies." },
      { op: "add", text: "7.1.1 Review QC reports for two supplies." },
      { op: "add", text: "7.1.2 Record the result." },
    ]);
    expect(byKey.abbreviations).toMatchObject({ change: "added", before: "", after: "QC: quality control" });
    expect(cmp.sections.filter((x) => x.change !== "unchanged").map((x) => x.key)).toEqual(["definition", "procedure", "abbreviations"]);
    const other = await effective(s, "Other", "x");
    await expect(as(s, s.checker, (c) => compareRevisions(c, d.revisionId, other.revisionId))).rejects.toThrow(/same document/);
    await expect(as(s, s.outsider, (c) => compareRevisions(c, d.revisionId, next.revisionId))).rejects.toThrow(/permission denied/);
  });

  it("diffs lines like a reviewer expects", () => {
    expect(diffLines("a\nb\nc", "a\nx\nc")).toEqual([
      { op: "same", text: "a" },
      { op: "del", text: "b" },
      { op: "add", text: "x" },
      { op: "same", text: "c" },
    ]);
    expect(diffLines("", "new")).toEqual([{ op: "add", text: "new" }]);
    expect(diffLines("old", "")).toEqual([{ op: "del", text: "old" }]);
  });
});
