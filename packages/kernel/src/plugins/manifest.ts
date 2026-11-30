import { readdirSync } from "node:fs";
import { z } from "zod";

const PLUGIN_ID = /^[a-z]{2,8}$/;
const RANGE = /^(\^|~|>=)?\d+\.\d+\.\d+$/;

const Dependency = z.object({
  plugin: z.string().regex(PLUGIN_ID, "invalid plugin id"),
  range: z.string().regex(RANGE, "invalid version range"),
});

const Manifest = z.object({
  id: z.string().regex(PLUGIN_ID, "invalid plugin id: 2 to 8 lower-case letters"),
  name: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "invalid version: use MAJOR.MINOR.PATCH"),
  kernelApi: z.string().regex(RANGE, "invalid kernelApi range"),
  dependsOn: z.array(Dependency),
  optionalDependsOn: z.array(Dependency),
  isoClauses: z.array(z.string().regex(/^\d+(\.\d+)*$/, "invalid isoClauses entry")),
  permissions: z.array(z.object({ key: z.string(), description: z.string().min(1) })),
  recordTypes: z.array(z.object({ key: z.string(), regulated: z.boolean() })),
  workflows: z.array(z.string()),
  events: z.object({ publishes: z.array(z.string()), subscribes: z.array(z.string()) }),
  gates: z.object({ provides: z.array(z.string()), consumes: z.array(z.string()) }),
  migrationsDir: z.string().min(1),
});

export type PluginManifestInput = z.input<typeof Manifest>;
export type PluginManifest = z.output<typeof Manifest>;

/** Validates a plugin manifest, including its namespace rules (KER-REQ-200, 201). */
export function definePluginManifest(input: PluginManifestInput): PluginManifest {
  const m = Manifest.parse(input);
  const inNamespace = (kind: string, keys: string[]): void => {
    for (const key of keys) {
      if (!key.startsWith(`${m.id}.`)) throw new Error(`${kind} "${key}" is outside the namespace of plugin "${m.id}"`);
    }
  };
  inNamespace("permission", m.permissions.map((p) => p.key));
  inNamespace("record type", m.recordTypes.map((r) => r.key));
  inNamespace("workflow", m.workflows);
  inNamespace("event", m.events.publishes);
  return m;
}

/** Checks the installed plugin set as a whole (KER-REQ-202). Throws on the first problem. */
export function checkInstalledPlugins(manifests: PluginManifest[]): void {
  const ids = new Set<string>();
  for (const m of manifests) {
    if (ids.has(m.id)) throw new Error(`duplicate plugin "${m.id}"`);
    ids.add(m.id);
  }
  for (const m of manifests) {
    for (const d of m.dependsOn) {
      if (!ids.has(d.plugin)) throw new Error(`"${m.id}" depends on "${d.plugin}", which is not installed`);
    }
    for (const file of readdirSync(m.migrationsDir).filter((f) => f.endsWith(".sql"))) {
      if (!file.startsWith(`${m.id}_`)) throw new Error(`migration "${file}" of plugin "${m.id}" must start with "${m.id}_"`);
    }
  }
}
