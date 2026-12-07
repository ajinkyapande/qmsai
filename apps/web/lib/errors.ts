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
  /** Every field the problem may be about, most likely first (the page uses the first one it finds). */
  fields?: string[];
}

/** Messages the modules write for missing or inconsistent input: the plain sentence and the fields they are about. */
const SPECIFIC: [RegExp, string, string[]][] = [
  [/has history in the system and cannot be deleted/i, "This user has history in the system, so they cannot be deleted. Disable the user instead, which keeps the record of what they did.", []],
  [/you cannot delete yourself/i, "You cannot delete your own account.", []],
  [/class needs a written rationale/i, "Please explain why this class was chosen.", ["classRationale"]],
  [/name the evaluation period/i, "Please give the evaluation period, for example FY 2026-27.", ["period"]],
  [/give a planned quantity and unit/i, "Please give the planned quantity and the unit.", ["plannedQuantity", "unit"]],
  [/give the customer and a quantity/i, "Please give the customer and the quantity.", ["customer", "quantity"]],
  [/give the customer and a contact/i, "Please give the customer and a contact.", ["customer", "contact"]],
  [/give the material lot, item, quantity and unit/i, "Please give the material lot, the item, the quantity and the unit.", ["materialLot", "item", "quantity", "unit"]],
  [/give the time of the reading/i, "Please give the time of the reading.", ["takenAt"]],
  [/action-limit excursion needs the NCR number/i, "An action-limit excursion needs the number of the NCR that records it.", ["ncrRef"]],
  [/give the decision and the NCR number/i, "Please give the decision and the NCR number.", ["decision", "ncrRef"]],
  [/give the impact, the batches affected/i, "Please describe the impact, the batches affected (or write none) and the actions taken.", ["impact", "affectedBatches", "actions"]],
  [/choose at least one report type/i, "Please choose at least one report type for a reportable complaint.", ["reportTypes"]],
  [/name the person entering/i, "Please give the name of the person entering.", ["person"]],
  [/a correction needs the corrected (entry|reading) and a reason/i, "Please give the corrected value and the reason for the correction.", ["summary", "value", "correctionReason", "reason"]],
  [/give the new version/i, "Please give the new version.", ["version"]],
  [/a form belongs to a parent document/i, "A form belongs to a parent document. Please choose it.", ["parentDocumentId"]],
  [/give the provider, the certificate reference/i, "Please give the provider, the certificate reference and the as-left result.", ["provider", "certificateRef", "asLeft"]],
  [/name the new edition/i, "Please give the new edition.", ["newEdition"]],
  [/give the authority and its reference/i, "Please give the authority and its reference.", ["authority", "authorityRef"]],
  [/software needs its version, intended use and risk class/i, "Software needs its version, intended use and risk class.", ["softwareVersion", "intendedUse", "riskClass"]],
  [/measuring instrument needs its range and required accuracy/i, "A measuring instrument needs its range and required accuracy.", ["range", "accuracy"]],
  [/give the protocol and report references and a summary/i, "Please give the protocol and report references and a summary.", ["protocolRef", "reportRef", "summary"]],
  [/give the rationale for the decision/i, "Please give the reason for the decision.", ["rationale"]],
  [/record the evidence seen/i, "Please record the evidence you saw.", ["evidence"]],
  [/a breakdown needs the root cause and the impact/i, "A breakdown needs its root cause and its impact on product.", ["rootCause", "impact"]],
  [/a reason is required: how is legacy approval evidenced/i, "Please say how the legacy approval is evidenced.", ["reason"]],
  [/a reason for the new revision is required/i, "Please give the reason for the new revision.", ["reason"]],
  [/give either the acknowledgement date or a justification/i, "Please give the date of acknowledgement, or the reason there is none.", ["acknowledgedOn", "justification"]],
  [/auditor must hold/i, "The auditor must be a qualified auditor.", ["auditorUserId"]],
  [/chair must hold/i, "The chair must be someone from top management.", ["chairUserId"]],
  [/stage names must be different/i, "Each stage needs a different name.", ["stages"]],
  [/every (attendee|auditee|holder) must be an active user|(participants|named recipients|owner|project manager|new owner) must be an active user/i, "Please choose people who are active users.", []],
];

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

  // Internal references that mean nothing to a reader: "(Q-047)".
  s = s.replace(/\s*\(Q-\d+\)/g, "");
  for (const [pattern, text, fields] of SPECIFIC) if (pattern.test(s)) return fields.length > 0 ? { text, field: fields[0] as string, fields } : { text };
  const only = /permission denied:\s*(only .+)$/i.exec(s);
  if (only) return { text: sentence(only[1] as string) };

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

  // An instruction written as an order ("give the customer", "name the product"): ask politely.
  const order = /^(give|name|choose|record|say|enter|write|add|select|state|describe|pick|confirm)\b\s*(.*)$/i.exec(s);
  if (order) return { text: sentence(`Please ${s.charAt(0).toLowerCase()}${s.slice(1)}`) };

  // A required value: "a name is required", "the title is required".
  const required = /^(?:an?|the)?\s*(.+?) (?:is|are) required\.?$/i.exec(s);
  if (required) return { text: `Please fill in ${required[1]}.`, hint: required[1] as string };
  return { text: sentence(s) };
}

/** The query string of an address that shows a refusal: the friendly text and, when known, the fields it is about. */
export function errorQuery(message: string): string {
  const f = friendlyError(message);
  const fields = f.fields ?? (f.field ? [f.field] : []);
  return `error=${encodeURIComponent(f.text)}${fields.length > 0 ? `&field=${encodeURIComponent(fields.join(","))}` : ""}`;
}

/** Friendly text for an error value (what actions put in the address after a refusal). */
export function userMessage(e: unknown): string {
  return friendlyError(e instanceof Error ? e.message : String(e)).text;
}

/** Friendly text for an already built message (a refusal's message). Idempotent. */
export function userText(message: string): string {
  return friendlyError(message).text;
}
