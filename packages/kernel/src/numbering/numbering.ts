import type pg from "pg";
import { z } from "zod";

const TOKEN = /\{([^}]*)\}/g;
const TokenName = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "invalid pattern: token names must be UPPER_CASE");
const Scheme = z.object({
  key: z.string().min(1),
  pattern: z
    .string()
    .refine((p) => [...p.matchAll(TOKEN)].filter((m) => m[1] === "SEQ").length === 1, {
      message: "invalid pattern: it needs exactly one {SEQ}",
    }),
  padding: z.number().int().min(1, "invalid padding: 1 to 10 digits").max(10, "invalid padding: 1 to 10 digits"),
});
const TOKEN_VALUE = /^[A-Za-z0-9_]+$/;

function tokenNames(pattern: string): string[] {
  return [...pattern.matchAll(TOKEN)].map((m) => m[1] as string);
}

/** Creates or replaces a numbering scheme in the current tenant (KER-REQ-110). */
export async function defineNumberingScheme(
  client: pg.ClientBase,
  input: { key: string; pattern: string; padding: number },
): Promise<void> {
  const scheme = Scheme.parse(input);
  for (const name of tokenNames(scheme.pattern)) TokenName.parse(name);
  await client.query(
    `INSERT INTO kernel.numbering_scheme (tenant_id, key, pattern, padding)
     VALUES (kernel.current_tenant_id(), $1, $2, $3)
     ON CONFLICT (tenant_id, key) DO UPDATE SET pattern = EXCLUDED.pattern, padding = EXCLUDED.padding`,
    [scheme.key, scheme.pattern, scheme.padding],
  );
}

/**
 * Returns the next number of a scheme for the given token values (KER-REQ-111..113). Gap-free per
 * tenant, scheme and token values: the counter row is locked until the transaction ends, and a
 * rollback releases the number.
 */
export async function nextNumber(
  client: pg.ClientBase,
  schemeKey: string,
  tokens: Record<string, string> = {},
): Promise<string> {
  const { rows } = await client.query<{ pattern: string; padding: number }>(
    `SELECT pattern, padding FROM kernel.numbering_scheme WHERE key = $1`,
    [schemeKey],
  );
  const scheme = rows[0];
  if (scheme === undefined) throw new Error(`unknown numbering scheme "${schemeKey}"`);

  const required = tokenNames(scheme.pattern).filter((t) => t !== "SEQ").sort();
  for (const name of required) {
    if (!(name in tokens)) throw new Error(`missing token ${name}`);
  }
  for (const [name, value] of Object.entries(tokens)) {
    if (!required.includes(name)) throw new Error(`unknown token ${name}`);
    if (!TOKEN_VALUE.test(value)) throw new Error(`invalid value for token ${name}`);
  }
  const scope = required.map((name) => `${name}=${tokens[name]}`).join(";");

  await client.query(
    `INSERT INTO kernel.number_sequence (tenant_id, scheme_key, scope, last_value)
     VALUES (kernel.current_tenant_id(), $1, $2, 0) ON CONFLICT DO NOTHING`,
    [schemeKey, scope],
  );
  const next = await client.query<{ last_value: string }>(
    `UPDATE kernel.number_sequence SET last_value = last_value + 1
     WHERE scheme_key = $1 AND scope = $2 RETURNING last_value`,
    [schemeKey, scope],
  );
  const value = (next.rows as [{ last_value: string }])[0].last_value;
  return scheme.pattern.replace(TOKEN, (_match, name: string) =>
    name === "SEQ" ? value.padStart(scheme.padding, "0") : (tokens[name] as string),
  );
}
