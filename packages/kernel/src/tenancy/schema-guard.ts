import type pg from "pg";

export interface TenancyViolation {
  table: string;
  problems: string[];
}

/**
 * Lists tables in the given schemas that break the tenancy rule (KER-REQ-010): every table needs
 * `tenant_id NOT NULL`, RLS enabled and forced, and at least one policy. Empty result = compliant.
 */
export async function findTenancyViolations(client: pg.ClientBase, schemas: string[]): Promise<TenancyViolation[]> {
  const { rows } = await client.query<{
    table: string;
    has_tenant: boolean;
    tenant_not_null: boolean;
    rls: boolean;
    forced: boolean;
    policies: number;
  }>(
    `SELECT n.nspname || '.' || c.relname AS table,
            a.attname IS NOT NULL AS has_tenant,
            coalesce(a.attnotnull, false) AS tenant_not_null,
            c.relrowsecurity AS rls,
            c.relforcerowsecurity AS forced,
            (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
     WHERE c.relkind IN ('r', 'p') AND n.nspname = ANY($1)
     ORDER BY 1`,
    [schemas],
  );
  return rows
    .map((r) => ({
      table: r.table,
      problems: [
        ...(r.has_tenant ? (r.tenant_not_null ? [] : ["tenant_id is nullable"]) : ["missing tenant_id"]),
        ...(r.rls ? [] : ["RLS not enabled"]),
        ...(r.forced ? [] : ["RLS not forced"]),
        ...(r.policies > 0 ? [] : ["no policy"]),
      ],
    }))
    .filter((v) => v.problems.length > 0);
}
