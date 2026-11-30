import { z } from "zod";

const common = {
  key: z.string().regex(/^[a-z][a-z0-9_]*$/, "invalid field key: use lower_snake_case"),
  label: z.string().min(1),
  required: z.boolean().optional(),
  classification: z.literal("health").optional(),
};

const Field = z.discriminatedUnion("type", [
  z.object({ ...common, type: z.literal("text"), maxLength: z.number().int().min(1).optional() }),
  z.object({ ...common, type: z.literal("textarea"), maxLength: z.number().int().min(1).optional() }),
  z.object({
    ...common,
    type: z.literal("number"),
    min: z.number().optional(),
    max: z.number().optional(),
    integer: z.boolean().optional(),
  }),
  z.object({ ...common, type: z.literal("date") }),
  z.object({ ...common, type: z.literal("boolean") }),
  z.object({ ...common, type: z.literal("select"), options: z.array(z.string().min(1)).min(1, "a choice field needs options") }),
]);

const Schema = z.object({ fields: z.array(Field).min(1) });

export type FormSchemaInput = z.input<typeof Schema>;
export type FormSchema = z.output<typeof Schema>;
export type FormField = FormSchema["fields"][number];

/** Validates a form schema (KER-REQ-190). */
export function parseFormSchema(input: FormSchemaInput): FormSchema {
  const schema = Schema.parse(input);
  const keys = new Set<string>();
  for (const f of schema.fields) {
    if (keys.has(f.key)) throw new Error(`duplicate field "${f.key}"`);
    keys.add(f.key);
    if (f.type === "number" && (f.min ?? -Infinity) > (f.max ?? Infinity)) {
      throw new Error(`field "${f.key}": min is greater than max`);
    }
  }
  return schema;
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function checkValue(field: FormField, value: unknown): string | null {
  switch (field.type) {
    case "text":
    case "textarea":
      if (typeof value !== "string") return "must be text";
      if (field.maxLength !== undefined && value.length > field.maxLength) return `longer than ${field.maxLength} characters`;
      return null;
    case "number":
      if (typeof value !== "number") return "must be a number";
      if (field.integer === true && !Number.isInteger(value)) return "must be a whole number";
      if (field.min !== undefined && value < field.min) return `must be at least ${field.min}`;
      if (field.max !== undefined && value > field.max) return `must be at most ${field.max}`;
      return null;
    case "date":
      return typeof value === "string" && isIsoDate(value) ? null : "must be a valid date (YYYY-MM-DD)";
    case "boolean":
      return typeof value === "boolean" ? null : "must be yes or no";
    case "select":
      return field.options.includes(value as string) ? null : `must be one of ${field.options.join(", ")}`;
  }
}

export type FormValidation = { ok: true; data: Record<string, unknown> } | { ok: false; errors: string[] };

/** Validates data against a schema and reports every problem at once (KER-REQ-191). */
export function validateFormData(schema: FormSchema, data: Record<string, unknown>): FormValidation {
  const errors: string[] = [];
  for (const field of schema.fields) {
    const value = data[field.key];
    if (value === undefined || value === null || value === "") {
      if (field.required === true) errors.push(`${field.key}: required`);
      continue;
    }
    const problem = checkValue(field, value);
    if (problem !== null) errors.push(`${field.key}: ${problem}`);
  }
  const known = new Set(schema.fields.map((f) => f.key));
  for (const key of Object.keys(data)) {
    if (!known.has(key)) errors.push(`${key}: unknown field`);
  }
  return errors.length === 0 ? { ok: true, data } : { ok: false, errors };
}
