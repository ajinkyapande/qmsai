import type pg from "pg";
import { viewRevision } from "./access";
import type { RevisionView, SectionValue } from "./documents";

export interface SearchHit {
  revisionId: string;
  docNumber: string;
  title: string;
  revisionNo: number;
  /** Matching words in [brackets]. */
  snippet: string;
}

/**
 * Full-text search over the effective revisions of the tenant: document number, title and section text (DOC-REQ-091).
 * Words are combined with AND; quoted phrases and "-word" work (web search syntax). Best matches first.
 */
export async function searchDocuments(client: pg.ClientBase, query: string, options: { limit?: number } = {}): Promise<SearchHit[]> {
  const q = query.trim();
  if (q === "") return [];
  const { rows } = await client.query<SearchHit>(
    `WITH docs AS (
       SELECT r.id, d.doc_number, d.title, r.revision_no,
              d.doc_number || ' ' || d.title || ' ' || coalesce((
                SELECT string_agg(v #>> '{}', ' ')
                  FROM doc.section_content sc, jsonb_path_query(sc.content, 'strict $.**') v
                 WHERE sc.revision_id = r.id AND NOT sc.not_applicable AND jsonb_typeof(v) = 'string'), '') AS body
         FROM doc.revision r JOIN doc.document d ON d.id = r.document_id
        WHERE r.status = 'effective'),
     q AS (SELECT websearch_to_tsquery('simple', $1) AS tsq)
     SELECT docs.id AS "revisionId", doc_number AS "docNumber", title, revision_no AS "revisionNo",
            ts_headline('simple', body, q.tsq, 'StartSel=[, StopSel=], MaxWords=24, MinWords=8, ShortWord=2') AS snippet
       FROM docs, q
      WHERE to_tsvector('simple', body) @@ q.tsq OR doc_number ILIKE $2
      ORDER BY ts_rank(to_tsvector('simple', body), q.tsq) DESC, doc_number
      LIMIT $3`,
    [q, `%${q.replace(/[%_\\]/g, "")}%`, options.limit ?? 25],
  );
  return rows;
}

/** Line diff (longest common subsequence): what a reviewer sees as removed, added and unchanged lines. */
export function diffLines(before: string, after: string): { op: "same" | "add" | "del"; text: string }[] {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  // dp[i * w + j] = length of the longest common subsequence of a[i..] and b[j..].
  const w = b.length + 1;
  const dp = new Array<number>((a.length + 1) * w).fill(0);
  const at = (i: number, j: number) => dp[i * w + j] as number;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const out: { op: "same" | "add" | "del"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ op: "same", text: a[i++] as string });
      j++;
    } else if (j >= b.length || (i < a.length && at(i + 1, j) >= at(i, j + 1))) {
      out.push({ op: "del", text: a[i++] as string });
    } else {
      out.push({ op: "add", text: b[j++] as string });
    }
  }
  return out;
}

function sectionText(contentType: string, value: SectionValue | undefined): string {
  if (value === undefined) return "";
  if (value.notApplicable) return "Not applicable";
  if (contentType === "list") return (value.content as string[]).join("\n");
  if (contentType === "procedure") return (value.content as { number: string; text: string }[]).map((st) => `${st.number} ${st.text}`).join("\n");
  return String(value.content);
}

export interface SectionComparison {
  key: string;
  number: string;
  heading: string;
  change: "unchanged" | "changed" | "added";
  before: string;
  after: string;
  diff: { op: "same" | "add" | "del"; text: string }[];
}

/**
 * Compares two revisions of the same document section by section (DOC-REQ-025), in the newer template's order.
 * Both revisions must be open to the user (DOC-REQ-050).
 */
export async function compareRevisions(
  client: pg.ClientBase,
  fromRevisionId: string,
  toRevisionId: string,
): Promise<{ from: RevisionView; to: RevisionView; sections: SectionComparison[] }> {
  const from = await viewRevision(client, fromRevisionId);
  const to = await viewRevision(client, toRevisionId);
  if (from.documentId !== to.documentId) throw new Error("only revisions of the same document can be compared");
  const templates = [...to.templateSections, ...from.templateSections.filter((s) => !to.templateSections.some((t) => t.key === s.key))];
  const sections = templates.map((t) => {
    const before = sectionText(t.contentType, from.sections[t.key]);
    const after = sectionText(t.contentType, to.sections[t.key]);
    // A section can only disappear through a template change; that shows as "changed" with its lines removed.
    const change: SectionComparison["change"] = before === after ? "unchanged" : before === "" ? "added" : "changed";
    return { key: t.key, number: t.number, heading: t.heading, change, before, after, diff: change === "unchanged" ? [] : diffLines(before, after) };
  });
  return { from, to, sections };
}
