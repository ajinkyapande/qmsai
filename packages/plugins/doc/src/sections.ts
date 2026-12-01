import { appendAuditEvent } from "@qms/kernel";
import type pg from "pg";
import { z } from "zod";
import { getRevision, type RevisionView } from "./documents";
import { requireDocPermission } from "./permissions";

const CONTENT = {
  text: { schema: z.string().trim().min(1), message: "expected text" },
  list: { schema: z.array(z.string()), message: "expected a list of text" },
  procedure: {
    schema: z.array(z.object({ number: z.string().regex(/^\d+(\.\d+)*$/), text: z.string().trim().min(1) })).min(1),
    message: "expected numbered steps (e.g. 7.1.1) with text",
  },
} as const;

function requireDraft(rev: RevisionView): void {
  if (rev.status !== "draft") throw new Error(`only a draft can be edited (revision is ${rev.status})`);
}

/**
 * Saves one section of a draft structured revision (DOC-REQ-010..012, 014). Content is checked against the
 * section type; "Not applicable" must be allowed by the template; `expectedLockVersion` guards concurrent edits.
 * Returns the new lock version.
 */
export async function saveSection(
  client: pg.ClientBase,
  input: { revisionId: string; sectionKey: string; content?: unknown; notApplicable?: boolean; expectedLockVersion: number },
): Promise<number> {
  const rev = await getRevision(client, input.revisionId, true);
  await requireDocPermission(client, "doc.revision.author", { typeCode: rev.typeCode, department: rev.department });
  if (rev.authoringMode === "file") throw new Error("file-based documents have no sections");
  requireDraft(rev);
  if (rev.lockVersion !== input.expectedLockVersion) {
    throw new Error("the revision was changed by someone else; reload it and try again");
  }
  const section = rev.templateSections.find((s) => s.key === input.sectionKey);
  if (section === undefined) throw new Error(`unknown section "${input.sectionKey}"`);

  let content: unknown = null;
  if (input.notApplicable === true) {
    if (!section.allowNa) throw new Error(`"${section.key}" cannot be marked not applicable`);
  } else {
    if (input.content === undefined) throw new Error(`"${section.key}" needs content or not applicable`);
    const rule = CONTENT[section.contentType];
    if (!rule.schema.safeParse(input.content).success) throw new Error(`${section.key}: ${rule.message}`);
    if (section.contentType === "procedure") {
      const seen = new Set<string>();
      for (const step of input.content as { number: string }[]) {
        if (seen.has(step.number)) throw new Error(`${section.key}: duplicate step number ${step.number}`);
        seen.add(step.number);
      }
    }
    content = input.content;
  }

  await client.query(
    `INSERT INTO doc.section_content (tenant_id, revision_id, section_key, content, not_applicable)
     VALUES (kernel.current_tenant_id(), $1, $2, $3, $4)
     ON CONFLICT (revision_id, section_key) DO UPDATE SET content = EXCLUDED.content, not_applicable = EXCLUDED.not_applicable`,
    [input.revisionId, input.sectionKey, JSON.stringify(content), input.notApplicable === true],
  );
  const lockVersion = rev.lockVersion + 1;
  await client.query(`UPDATE doc.revision SET lock_version = $2 WHERE id = $1`, [input.revisionId, lockVersion]);
  await appendAuditEvent(client, {
    action: "doc.section.saved",
    recordType: "doc.revision",
    recordId: input.revisionId,
    recordVersion: rev.revisionNo,
    after: { section: input.sectionKey, notApplicable: input.notApplicable === true },
  });
  return lockVersion;
}

/** Replaces the links of a draft revision to other documents (DOC-REQ-015). Targets must exist. */
export async function setRevisionLinks(
  client: pg.ClientBase,
  input: { revisionId: string; links: { type: "annexure" | "reference" | "cross_reference"; targetDocumentId: string }[] },
): Promise<void> {
  const rev = await getRevision(client, input.revisionId, true);
  await requireDocPermission(client, "doc.revision.author", { typeCode: rev.typeCode, department: rev.department });
  requireDraft(rev);
  await client.query(`DELETE FROM doc.link WHERE revision_id = $1`, [input.revisionId]);
  for (const link of input.links) {
    await client.query(
      `INSERT INTO doc.link (tenant_id, revision_id, link_type, target_document_id) VALUES (kernel.current_tenant_id(), $1, $2, $3)`,
      [input.revisionId, link.type, link.targetDocumentId],
    );
  }
  await appendAuditEvent(client, { action: "doc.links.set", recordType: "doc.revision", recordId: input.revisionId, after: input.links });
}

/** Warnings about links to withdrawn documents (DOC-REQ-015). */
export async function linkWarnings(client: pg.ClientBase, revisionId: string): Promise<string[]> {
  const { rows } = await client.query<{ link_type: string; doc_number: string }>(
    `SELECT l.link_type, d.doc_number FROM doc.link l JOIN doc.document d ON d.id = l.target_document_id
     WHERE l.revision_id = $1 AND d.status = 'withdrawn' ORDER BY l.link_type, d.doc_number`,
    [revisionId],
  );
  return rows.map((r) => `${r.link_type} ${r.doc_number} is withdrawn`);
}

/** Required template sections with neither content nor "Not applicable" (DOC-REQ-011). */
export function missingSections(rev: RevisionView): string[] {
  return rev.templateSections.filter((s) => s.required && rev.sections[s.key] === undefined).map((s) => s.key);
}
