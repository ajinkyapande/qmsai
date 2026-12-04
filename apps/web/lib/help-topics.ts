// Browser-safe part of the in-app help: the topic list and which topic explains which screen (no file access here).
/** One Markdown file per topic under apps/web/content/help (written for non-technical readers). */
export interface HelpTopic {
  slug: string;
  file: string;
  title: string;
  group: string;
  summary: string;
}

export const HELP_TOPICS: HelpTopic[] = [
  { slug: "getting-started", file: "01-getting-started", title: "Getting started", group: "Start here", summary: "The screen, signing in, e-signatures, notifications and your profile." },
  { slug: "roles-and-permissions", file: "02-roles-and-permissions", title: "Roles and permissions", group: "Start here", summary: "Who can create, approve, release and administer what; every demo role." },
  { slug: "documents", file: "03-documents", title: "Documents (SOPs, forms)", group: "Quality system", summary: "Writing, checking, approving and reviewing controlled documents." },
  { slug: "training", file: "04-training", title: "Training", group: "Quality system", summary: "Training assigned by approved SOPs, assessments and trainer verification." },
  { slug: "changes", file: "05-changes", title: "Change control", group: "Quality system", summary: "Raising, assessing, approving and closing a change." },
  { slug: "policy-and-objectives", file: "16-policy-and-objectives", title: "Quality policy and objectives", group: "Quality system", summary: "The policy everyone confirms and the measurable objectives." },
  { slug: "organisation-and-communication", file: "17-organisation-and-communication", title: "Organisation and communication", group: "Quality system", summary: "Positions, RACI, the Management Representative and the communication log." },
  { slug: "management-review", file: "18-management-review", title: "Management review", group: "Quality system", summary: "The twelve inputs, the decisions and the signed minutes." },
  { slug: "nonconformance-capa", file: "06-nonconformance-capa", title: "Nonconformance (NCR) and CAPA", group: "Quality events", summary: "Problems, what to do with the product, and fixing the root cause." },
  { slug: "internal-audits", file: "07-internal-audits", title: "Internal audits", group: "Quality events", summary: "Planning, checklist, findings and reports." },
  { slug: "complaints", file: "08-complaints", title: "Complaints and reports to authorities", group: "Quality events", summary: "Logging, investigating, deciding reportability and reporting." },
  { slug: "notices-and-recall", file: "09-notices-and-recall", title: "Advisory notices and recalls", group: "Quality events", summary: "Telling customers, the distribution list and acknowledgements." },
  { slug: "suppliers", file: "10-suppliers", title: "Suppliers", group: "Operations", summary: "Classes, scopes, quality agreements, approval and evaluation." },
  { slug: "equipment", file: "11-equipment", title: "Equipment and calibration", group: "Operations", summary: "Registering, calibrating and maintaining machines and instruments." },
  { slug: "environment", file: "12-environment", title: "Work environment", group: "Operations", summary: "Cleanroom readings, excursions, entry checks and trends." },
  { slug: "validation", file: "13-validation", title: "Validation", group: "Operations", summary: "Proving processes and software work, and revalidating." },
  { slug: "production", file: "14-production", title: "Production and traceability", group: "Operations", summary: "Batch records, deviations, release, dispatch and recalls." },
  { slug: "design", file: "15-design", title: "Design and development", group: "Operations", summary: "Design projects from plan to completion." },
  { slug: "administration", file: "19-administration", title: "Administration", group: "Administration", summary: "Users, document access, retention, import and QMS scope." },
  { slug: "glossary", file: "20-glossary", title: "Glossary", group: "Reference", summary: "Every term used in the system, in plain words." },
];

/** The help topic that explains the screen at a path (the ? icon in the top bar opens it). */
export function topicForPath(pathname: string): string | null {
  const rules: [RegExp, string][] = [
    [/^\/help\/([a-z-]+)/, "$1"],
    [/^\/documents/, "documents"],
    [/^\/training/, "training"],
    [/^\/changes/, "changes"],
    [/^\/quality\/audit/, "internal-audits"],
    [/^\/quality/, "nonconformance-capa"],
    [/^\/complaints/, "complaints"],
    [/^\/notices/, "notices-and-recall"],
    [/^\/suppliers/, "suppliers"],
    [/^\/equipment/, "equipment"],
    [/^\/environment/, "environment"],
    [/^\/validation/, "validation"],
    [/^\/production/, "production"],
    [/^\/design/, "design"],
    [/^\/(objectives|policy)/, "policy-and-objectives"],
    [/^\/(organisation|communications)/, "organisation-and-communication"],
    [/^\/reviews/, "management-review"],
    [/^\/admin/, "administration"],
    [/^\/(profile|notifications)/, "getting-started"],
    [/^\/$/, "getting-started"],
  ];
  for (const [re, slug] of rules) {
    const m = re.exec(pathname);
    if (m) return slug === "$1" ? (m[1] as string) : slug;
  }
  return null;
}

