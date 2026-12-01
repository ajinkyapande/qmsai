import type { NextConfig } from "next";

// PROTOTYPE UI (user decision 2026-11-30): screens are excluded from the coverage gate; all rules live in
// tested packages (@qms/kernel, @qms/doc, @qms/auth). Workspace packages ship TypeScript source.
const config: NextConfig = {
  transpilePackages: ["@qms/kernel", "@qms/doc", "@qms/peo", "@qms/auth", "@qms/email", "@qms/storage"],
  serverExternalPackages: ["pg", "@react-pdf/renderer", "pdf-lib"],
  // Do not generate AGENTS.md in the app folder.
  agentRules: false,
  // Keep the dev-mode badge out of the screens (it covered the theme button in user-guide screenshots).
  devIndicators: false,
};

export default config;
