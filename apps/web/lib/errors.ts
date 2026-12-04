/**
 * What people read when something is refused (user decision 2026-12-04): plain sentences that start with a capital
 * letter and end with a full stop, and nothing internal (no permission keys, gate ids, status codes, database or
 * validation-library wording). A problem that belongs to one field also names the field, so the page can show it
 * beside that field instead of in a banner at the top.
 */
export interface FriendlyError {
  text: string;
  /** Name of the form field the problem is about, when known. */
  field?: string;
  /** Words from the field's label, when only the topic is known (for example "reason"). */
  hint?: string;
}

const GENERIC = "Something went wrong and your change was not saved. Please check the information and try again.";

const GATES: Record<string, string> = {
  "mgt.change.disposition": "Every required function must sign its impact assessment before the change can be approved.",
  "mgt.change.closure": "Complete or cancel every action before the change can be closed.",
  "mgt.review.closure": "Finish every action of the review before it can be closed.",
  "mgt.review.minutes": "Every review input needs data or a note before the minutes can be approved.",
  "cus.complaint.closure": "Submit every required report to the authority before the complaint can be closed.",
  "cus.notice.closure": "Every recipient must acknowledge, or have a reason recorded, before the notice can be closed.",
  "cus.notice.recipients": "Add at least one recipient before the notice can be approved.",
  "ddv.project.complete": "The design file is not complete yet.",
  "eqp.equipment.return": "QA must sign an impact assessment before this equipment can return to service.",
  "ops.batch.release": "Resolve every deviation, and make sure the lot is not on hold, before releasing the batch.",
  "qev.audit.closure": "Close the corrective actions raised by this audit before closing it.",
  "qev.capa.implemented": "Complete every planned action before marking the implementation complete.",
  "qev.capa.plan": "Record the root cause and at least one action before submitting the plan.",
  "qev.nc.closure": "Raise the required corrective action and verify any rework before closing this nonconformance.",
  "sup.approval.approve": "The supplier needs a class and, where the class requires it, an effective quality agreement for this scope.",
  "val.item.approve": "Every required validation stage needs a passing record before approval.",
};

const words = (camel: string) => camel.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
const sentence = (s: string) => {
  // Line breaks are kept: some messages are lists the person copies from (for example the import check).
  const t = s.replace(/[ \t]+/g, " ").replace(/ *\n+ */g, "\n").trim();
  if (t === "") return t;
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
};

/** True when the text still carries something internal: dotted ids, snake_case, codes, SQL or library wording. */
const looksInternal = (raw: string) => {
  const s = raw.replace(/\S+@\S+/g, "e-mail"); // an address such as ana.k@x.example is not an internal name
  return /\b[a-z]+(\.[a-z_]+){1,}\b/.test(s) || /undefined|\bnull\b|NaN|\bERR_|ZodError|constraint|violates|relation "|syntax error|\bat \S+\.(ts|js)|ECONN|timeout|stack|\$\d/i.test(s);
};

/** Turns any raw error text into a friendly one (idempotent: friendly text stays as it is). */
export function friendlyError(raw: string): FriendlyError {
  let s = raw.trim();
  if (s === "") return { text: GENERIC };

  // Already friendly (translated once when the address was built): keep the sentence and still name its field.
  if (/^Your password was not accepted/.test(s) || /^Please type your password/.test(s)) return { text: s, field: "password" };
  if (/^Please give a reason\.$/.test(s)) return { text: s, field: "reason" };
  if (/^Please say what needs to change\.$/.test(s)) return { text: s, field: "comment" };
  const filled = /^Please fill in (.+)\.$/.exec(s);
  if (filled) return { text: s, hint: filled[1] as string };

  // Validation-library errors arrive as a JSON list of issues with the field path.
  if (s.startsWith("[")) {
    try {
      const issues = JSON.parse(s) as { path?: (string | number)[]; message?: string; code?: string }[];
      const first = issues[0];
      const named = first?.path?.[0] === undefined ? undefined : String(first.path[0]);
      const field = named !== undefined && first?.path?.length === 1 && /^[A-Za-z][A-Za-z0-9_]*$/.test(named) ? named : undefined; // never show an internal path
      const label = field === undefined ? "this field" : words(field);
      const missing = first?.code === "too_small" || first?.code === "invalid_type" || /required|expected/i.test(first?.message ?? "");
      const text = missing ? `Please fill in ${label}.` : `Please check ${label}.`;
      return field === undefined ? { text: "Some of the information is not valid. Please check the form and try again." } : { text, field };
    } catch {
      return { text: GENERIC };
    }
  }

  // Workflow refusals: "x" refused (code): message
  s = s.replace(/^[^:\n]{1,60}? refused \([a-z_]+\):\s*/i, "");
  s = s.replace(/(required sections are missing)\s*\n\s*(Missing sections:)/i, "$1. $2");
  const gate = /^gate failed:\s*(.+)$/i.exec(s);
  if (gate) {
    const ids = (gate[1] as string).split(",").map((x) => x.trim());
    return { text: ids.map((id) => GATES[id] ?? "A required condition is not met yet.").filter((v, i, a) => a.indexOf(v) === i).join(" ") };
  }
  if (/invalid email or password|sign-in failed/i.test(s)) return { text: "The e-mail or password is not correct. Please try again." };
  if (/missing permission|permission denied/i.test(s)) return { text: "You do not have permission to do this. Ask your administrator if you need it." };
  if (/no signed-in user/i.test(s)) return { text: "Please sign in again." };
  if (/e-signature rejected|signature_rejected/i.test(s)) return { text: "Your password was not accepted, so nothing was signed.", field: "password" };
  if (/needs an e-signature/i.test(s)) return { text: "Please type your password to sign this step.", field: "password" };
  if (/^say what needs to change/i.test(s)) return { text: "Please say what needs to change.", field: "comment" };
  if (/needs a reason|reason is required|give a reason/i.test(s)) return { text: "Please give a reason.", field: "reason" };
  const notAllowed = /is not allowed in state "([^"]+)"/i.exec(s);
  if (notAllowed) return { text: `This step is not available while the record is ${words(notAllowed[1] as string)}.` };
  if (/record is closed/i.test(s)) return { text: "This record is closed and can no longer be changed." };
  if (/instance is at version/i.test(s)) return { text: "Someone else changed this record while you were working. Reload the page and try again." };
  if (/segregation of duties/i.test(s)) return { text: "Another person must do this step, because you already took part in an earlier step on this record." };
  if (/duplicate key|already exists/i.test(s) && /duplicate key/i.test(s)) return { text: "That already exists. Please use a different value." };
  if (/unknown (user|record|document|item|project|batch|supplier|lot)|not found/i.test(s) && looksInternal(s) === false) return { text: sentence(s) };
  if (looksInternal(s)) return { text: GENERIC };
  // Section keys in a list of missing sections become plain words (other codes, which people may have to type, stay).
  s = s.replace(/(Missing sections:\s*)(.+)$/i, (_m, head: string, list: string) => head + list.replace(/_/g, " "));

  // A required value: "a name is required", "the title is required".
  const required = /^(?:an?|the)?\s*(.+?) (?:is|are) required\.?$/i.exec(s);
  if (required) return { text: `Please fill in ${required[1]}.`, hint: required[1] as string };
  return { text: sentence(s) };
}

/** Friendly text for an error value (what actions put in the address after a refusal). */
export function userMessage(e: unknown): string {
  return friendlyError(e instanceof Error ? e.message : String(e)).text;
}

/** Friendly text for an already built message (a refusal's message). Idempotent. */
export function userText(message: string): string {
  return friendlyError(message).text;
}
