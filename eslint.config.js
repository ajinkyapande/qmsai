// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import boundaries from "eslint-plugin-boundaries";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/coverage/**", "**/dist/**", "docs/**", "**/.next/**", "**/next-env.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["packages/**/*.ts", "apps/**/*.ts", "apps/**/*.tsx"],
    plugins: { boundaries },
    settings: {
      // Match element patterns from the repo root, whatever directory ESLint runs in.
      "boundaries/root-path": import.meta.dirname,
      // Resolve extensionless TypeScript imports; unresolved imports would otherwise escape the rule.
      "import/resolver": { node: { extensions: [".ts", ".js"] } },
      "boundaries/elements": [
        { type: "kernel", pattern: "packages/kernel" },
        { type: "plugin", pattern: "packages/plugins/*", capture: ["plugin"] },
        { type: "adapter", pattern: "packages/adapters/*", capture: ["adapter"] },
        { type: "app", pattern: "apps/*" },
      ],
    },
    rules: {
      // KER-REQ-003 / CLAUDE.md rule 1: kernel never imports plugins; plugins never import other plugins.
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            { from: { element: { type: "kernel" } }, allow: { to: { element: { type: "kernel" } } } },
            { from: { element: { type: "plugin" } }, allow: { to: { element: { type: "kernel" } } } },
            {
              from: { element: { type: "plugin" } },
              allow: { to: { element: { type: "plugin", captured: { plugin: "{{ from.element.captured.plugin }}" } } } },
            },
            // Adapters implement kernel ports; the app composes kernel, plugins and adapters.
            { from: { element: { type: "adapter" } }, allow: { to: { element: { types: ["kernel", "adapter"] } } } },
            { from: { element: { type: "app" } }, allow: { to: { element: { types: ["kernel", "plugin", "adapter", "app"] } } } },
          ],
        },
      ],
    },
  },
  {
    // KER-REQ-003, package-name imports (the boundaries resolver does not follow package "exports").
    files: ["packages/kernel/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@qms/*"], message: "The kernel must not import plugins or other workspace packages." }] },
      ],
    },
  },
  {
    files: ["packages/adapters/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@qms/*", "!@qms/kernel"], message: "Adapters may only import @qms/kernel." }] },
      ],
    },
  },
  {
    files: ["packages/plugins/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@qms/*", "!@qms/kernel"], message: "Plugins may only import @qms/kernel; talk to other plugins through events, ports or gates." },
          ],
        },
      ],
    },
  },
  {
    // Allow dropping fields with rest destructuring: const { omitted, ...rest } = value.
    files: ["**/*.ts"],
    rules: { "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }] },
  },
  {
    // Tests may assert presence with `!` after checking results.
    files: ["**/test/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    // Developer scripts (pnpm verify, rtm, uncovered, local:reset, ship:live) run in Node; they strip ANSI colours.
    files: ["scripts/**/*.mjs", "apps/web/scripts/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", fetch: "readonly", setTimeout: "readonly", URL: "readonly" } },
    rules: { "no-control-regex": "off" },
  },
);
