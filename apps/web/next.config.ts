import type { NextConfig } from "next";

// PROTOTYPE UI (user decision 2026-11-30): screens are excluded from the coverage gate; all rules live in
// tested packages (@qms/kernel, @qms/doc, @qms/auth). Workspace packages ship TypeScript source.
const config: NextConfig = {
  transpilePackages: ["@qms/kernel", "@qms/doc", "@qms/auth"],
  serverExternalPackages: ["pg"],
  // Do not generate AGENTS.md in the app folder.
  agentRules: false,
};

export default config;
