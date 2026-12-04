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
  // DOC-REQ-013: uploaded PDFs of file-based documents (the package limit is 20 MB; Vercel functions accept ~4.5 MB).
  // The in-app help is read from Markdown files at request time: make sure they ship with the server functions.
  outputFileTracingIncludes: { "/help": ["./content/help/**/*"], "/help/[topic]": ["./content/help/**/*"] },
  experimental: { serverActions: { bodySizeLimit: "20mb" } },
};

export default config;
