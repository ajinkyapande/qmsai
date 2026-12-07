"use server";
// PROTOTYPE server actions: parse forms, call tested packages, redirect with a message. No business rules here.
import { acknowledgeRevision, actOnRevision, setFormSchema, attachRevisionFile, setQmsScope, checkLegacyImport, disposeRevision, importDocxIntoDraft, importLegacyDocument, parseSopDocx, setRetentionClass, completePeriodicReview, createDocument, reassignOwner, recordExternalCheck, registerExternalDocument, saveSection, setDistribution, setRoleScope, startRevision, withdrawExternalDocument, type RevisionAction } from "@qms/doc";
import { markNotificationsRead } from "@qms/kernel";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  acknowledgeTraining,
  copyQuestionBank,
  setQuestionBank,
  submitAssessment,
  verifyTraining,
  type QuestionInput,
} from "@qms/peo";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery, userMessage } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);

export async function signIn(form: FormData): Promise<void> {
  let failed = "";
  try {
    await qms().auth.api.signInEmail({ body: { email: text(form, "email"), password: String(form.get("password") ?? "") }, headers: await headers() });
  } catch (e) {
    failed = message(e);
  }
  redirect(failed ? withParam("/login", "error", `Sign-in failed: ${failed}`) : "/");
}

export async function signOut(): Promise<void> {
  await qms().auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function createDocumentAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const department = text(form, "department");
  const parentDocumentId = text(form, "parentDocumentId");
  let target: string;
  try {
    const created = await asUser(user, (c) =>
      createDocument(c, {
        typeCode: text(form, "typeCode"),
        title: text(form, "title"),
        ...(department ? { department } : {}),
        ...(parentDocumentId ? { parentDocumentId } : {}),
      }),
    );
    target = withParam(`/documents/${created.revisionId}`, "ok", `Created ${created.docNumber} revision 00 (draft).`);
  } catch (e) {
    target = withParam("/documents", "error", message(e));
  }
  redirect(target);
}

function parseSection(contentType: string, raw: string): unknown {
  const lines = raw.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  if (contentType === "list") return lines;
  if (contentType === "procedure") {
    return lines.map((l) => {
      const space = l.indexOf(" ");
      return space < 0 ? { number: l, text: "" } : { number: l.slice(0, space), text: l.slice(space + 1).trim() };
    });
  }
  return raw.trim();
}

export async function saveSectionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const sectionKey = text(form, "sectionKey");
  const notApplicable = form.get("notApplicable") === "on";
  let target: string;
  try {
    await asUser(user, (c) =>
      saveSection(c, {
        revisionId,
        sectionKey,
        expectedLockVersion: Number(text(form, "lockVersion")),
        ...(notApplicable ? { notApplicable: true } : { content: parseSection(text(form, "contentType"), String(form.get("value") ?? "")) }),
      }),
    );
    target = withParam(`/documents/${revisionId}`, "ok", `Saved section ${sectionKey}.`) + `#s-${sectionKey}`;
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e)) + `#s-${sectionKey}`;
  }
  redirect(target);
}

export async function revisionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const action = text(form, "action") as RevisionAction;
  const password = String(form.get("password") ?? "");
  const reason = text(form, "reason");
  const effectiveDate = text(form, "effectiveDate");
  const result = await asUser(user, (c) =>
    actOnRevision(
      c,
      { gates: qms().gates, verifier: verifierFor(user) },
      {
        revisionId,
        action,
        ...(reason ? { reason } : {}),
        ...(password ? { signature: { credentials: { password } } } : {}),
        ...(effectiveDate ? { effectiveDate } : {}),
      },
    ),
  );
  if (result.ok) await afterAction();
  const target = result.ok
    ? withParam(`/documents/${revisionId}`, "ok", `"${action}" done — status is now ${result.status}.`)
    : withParam(
        `/documents/${revisionId}`,
        "error",
        `"${action}" refused (${result.code}): ${result.message}${result.missing ? `\nMissing sections: ${result.missing.join(", ")}` : ""}`,
      );
  redirect(target);
}

export async function startRevisionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const documentId = text(form, "documentId");
  const from = text(form, "fromRevisionId");
  let target: string;
  try {
    const next = await asUser(user, (c) =>
      startRevision(c, {
        documentId,
        changeType: text(form, "changeType") as "substantive" | "periodic_no_change",
        reason: text(form, "reason"),
      }),
    );
    target = withParam(`/documents/${next.revisionId}`, "ok", `Started revision ${String(next.revisionNo).padStart(2, "0")} (draft).`);
  } catch (e) {
    target = withParam(`/documents/${from}`, "error", message(e));
  }
  redirect(target);
}

export async function periodicReviewAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const outcome = text(form, "outcome") as "no_change" | "revision_needed";
  const comment = text(form, "comment");
  let target: string;
  try {
    const result = await asUser(user, (c) =>
      completePeriodicReview(c, verifierFor(user), {
        revisionId,
        outcome,
        ...(comment ? { comment } : {}),
        credentials: { password: String(form.get("password") ?? "") },
      }),
    );
    if (result.ok) await afterAction();
    if (!result.ok) target = withParam(`/documents/${revisionId}`, "error", `Periodic review refused (${result.code}): ${result.message}`);
    else if (result.newRevisionId) target = withParam(`/documents/${result.newRevisionId}`, "ok", "Periodic review recorded. A new revision draft was opened.");
    else target = withParam(`/documents/${revisionId}`, "ok", `Periodic review recorded. Next review due ${result.nextDueDate}.`);
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- training (PEO)

/**
 * Question bank text, one question per line (marks last):
 *   TF | Vendors are evaluated once a year. | true | 2
 *   FILL | A purchase is made against a ____ order. | Purchase; Work | 2
 */
function parseQuestions(raw: string): QuestionInput[] {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .map((line, i) => {
      const [kind, qText, answer, marks] = line.split("|").map((p) => p.trim());
      const where = `line ${i + 1}`;
      if (!qText || !answer || !marks) throw new Error(`${where}: expected "TF | question | true/false | marks" or "FILL | question | answer; answer | marks"`);
      const m = Number(marks);
      if (kind?.toUpperCase() === "TF") {
        if (!/^(true|false)$/i.test(answer)) throw new Error(`${where}: the key of a true/false question must be true or false`);
        return { kind: "true_false", text: qText, keyTrue: answer.toLowerCase() === "true", marks: m };
      }
      if (kind?.toUpperCase() === "FILL") return { kind: "fill_in", text: qText, accepted: answer.split(";").map((a) => a.trim()).filter(Boolean), marks: m };
      throw new Error(`${where}: start with TF or FILL`);
    });
}

export async function setQuestionBankAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    const n = await asUser(user, (c) => setQuestionBank(c, { revisionId, questions: parseQuestions(String(form.get("questions") ?? "")) }));
    target = withParam(`/documents/${revisionId}`, "ok", `Saved ${n} assessment question${n === 1 ? "" : "s"}.`);
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", `Question bank not saved: ${message(e)}`);
  }
  redirect(`${target}#training`);
}

export async function copyQuestionBankAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    const n = await asUser(user, (c) => copyQuestionBank(c, revisionId));
    target = withParam(`/documents/${revisionId}`, "ok", `Copied ${n} questions from the previous revision.`);
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(`${target}#training`);
}

export async function submitAssessmentAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const assignmentId = text(form, "assignmentId");
  const answers: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("q_")) continue;
    const id = k.slice(2);
    answers[id] = v === "true" ? true : v === "false" ? false : String(v);
  }
  const password = String(form.get("password") ?? "");
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      form.get("mode") === "acknowledgement"
        ? acknowledgeTraining(c, verifierFor(user), { assignmentId, credentials: { password } })
        : submitAssessment(c, verifierFor(user), { assignmentId, answers, credentials: { password } }),
    );
    if (!r.ok) target = withParam(`/training/${assignmentId}`, "error", `Refused (${r.code}): ${r.message}`);
    else if (r.score === null) target = withParam(`/training/${assignmentId}`, "ok", "Read and understood — recorded. Your trainer verifies it next.");
    else
      target = withParam(
        `/training/${assignmentId}`,
        r.passed ? "ok" : "error",
        `Attempt ${r.attemptNo}: ${r.score}/${r.maxScore} (${r.percent}%) — ${r.passed ? "passed. Your trainer verifies it next." : "not passed. Read the SOP again and retry."}`,
      );
  } catch (e) {
    target = withParam(`/training/${assignmentId}`, "error", message(e));
  }
  redirect(target);
}

export async function verifyTrainingAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const assignmentId = text(form, "assignmentId");
  let target: string;
  try {
    const r = await asUser(user, (c) => verifyTraining(c, verifierFor(user), { assignmentId, credentials: { password: String(form.get("password") ?? "") } }));
    if (r.ok) await afterAction();
    target = r.ok ? withParam("/training", "ok", "Training verified.") : withParam("/training", "error", `Verification refused (${r.code}): ${r.message}`);
  } catch (e) {
    target = withParam("/training", "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- notifications

export async function markAllReadAction(): Promise<void> {
  const user = await currentUser();
  await asUser(user, (c) => markNotificationsRead(c, user.userId));
  redirect("/notifications");
}

// ---------------------------------------------------------------- user administration (AUTH-REQ-006..009)

const roleKeys = (form: FormData) => form.getAll("roleKeys").map(String);

async function adminAction(okMessage: string, fn: (adminUserId: string) => Promise<unknown>): Promise<never> {
  const user = await currentUser();
  let target: string;
  try {
    await fn(user.userId);
    await afterAction();
    target = withParam("/admin/users", "ok", okMessage);
  } catch (e) {
    target = withParam("/admin/users", "error", message(e));
  }
  redirect(target);
}

export async function inviteUserAction(form: FormData): Promise<void> {
  const email = text(form, "email");
  await adminAction(`Invitation sent to ${email}.`, (adminId) => qms().users.inviteUser(adminId, { email, name: text(form, "name"), roleKeys: roleKeys(form) }));
}

export async function resendInvitationAction(form: FormData): Promise<void> {
  await adminAction("Invitation sent again.", (adminId) => qms().users.resendInvitation(adminId, text(form, "userId")));
}

export async function deleteUserAction(form: FormData): Promise<void> {
  await adminAction("User deleted.", (adminId) => qms().users.deleteUser(adminId, { userId: text(form, "userId"), reason: text(form, "reason") }));
}

export async function setUserRolesAction(form: FormData): Promise<void> {
  await adminAction("Roles saved.", (adminId) =>
    qms().users.setUserRoles(adminId, { userId: text(form, "userId"), roleKeys: roleKeys(form), reason: text(form, "reason") }),
  );
}

export async function setUserActiveAction(form: FormData): Promise<void> {
  const active = text(form, "active") === "true";
  await adminAction(active ? "User enabled." : "User disabled.", (adminId) =>
    qms().users.setUserActive(adminId, { userId: text(form, "userId"), active, reason: text(form, "reason") || (active ? "Re-enabled" : "Disabled") }),
  );
}

// ---------------------------------------------------------------- passwords (public pages)

export async function forgotPasswordAction(form: FormData): Promise<void> {
  try {
    await qms().users.requestPasswordReset(text(form, "email"));
  } catch (e) {
    console.error("password reset request failed", e);
  }
  // Same answer whether or not the address exists (AUTH-REQ-007).
  redirect(withParam("/forgot-password", "ok", "If this address has an account, a link to choose a new password is on its way."));
}

export async function resetPasswordAction(form: FormData): Promise<void> {
  const token = text(form, "token");
  const password = String(form.get("password") ?? "");
  let target: string;
  if (password !== String(form.get("confirm") ?? "")) {
    target = `/reset-password?token=${encodeURIComponent(token)}&error=${encodeURIComponent("The two passwords do not match.")}`;
  } else {
    try {
      await qms().users.resetPassword(token, password);
      target = withParam("/login", "ok", "Password saved. Sign in with your e-mail and new password.");
    } catch (e) {
      target = `/reset-password?token=${encodeURIComponent(token)}&error=${encodeURIComponent(userMessage(e))}`;
    }
  }
  redirect(target);
}

// ---------------------------------------------------------------- document access (DOC-REQ-092, 095)

export async function reassignOwnerAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    await asUser(user, (c) => reassignOwner(c, { documentId: text(form, "documentId"), newOwnerUserId: text(form, "newOwnerUserId"), reason: text(form, "reason") }));
    target = withParam(`/documents/${revisionId}`, "ok", "Owner reassigned.");
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(target);
}

// Scopes as text, one per line or comma-separated: "SOP/QA", "* / SCM" (any type), "SOP / *". Empty = all documents.
export async function setRoleScopeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const scopes = text(form, "scopes")
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [typeCode, department] = s.split("/").map((p) => p.trim());
        if (!typeCode || !department) throw new Error(`"${s}": write TYPE/DEPARTMENT, e.g. SOP/QA or */SCM`);
        return { typeCode, department };
      });
    await asUser(user, (c) => setRoleScope(c, { roleKey: text(form, "roleKey"), scopes }));
    target = withParam("/admin/document-access", "ok", "Scope saved.");
  } catch (e) {
    target = withParam("/admin/document-access", "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- distribution and read acknowledgement (DOC-REQ-051, 052)

export async function setDistributionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    await asUser(user, (c) =>
      setDistribution(c, { documentId: text(form, "documentId"), roleKeys: form.getAll("roleKeys").map(String), userIds: form.getAll("userIds").map(String) }),
    );
    target = withParam(`/documents/${revisionId}`, "ok", "Distribution list saved.");
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(`${target}#distribution`);
}

export async function acknowledgeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    await asUser(user, (c) => acknowledgeRevision(c, revisionId));
    target = withParam(`/documents/${revisionId}`, "ok", "Recorded: read and understood.");
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- file-based documents (DOC-REQ-013)

export async function attachFileAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  const file = form.get("file");
  let target: string;
  try {
    if (!(file instanceof Blob) || file.size === 0) throw new Error("choose a PDF file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = "name" in file && typeof file.name === "string" && file.name !== "" ? file.name : "document.pdf";
    await asUser(user, (c) => attachRevisionFile(c, qms().files, { revisionId, fileName: name, contentType: file.type || "application/pdf", bytes }));
    target = withParam(`/documents/${revisionId}`, "ok", `Attached ${name}.`);
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- external documents register (DOC-REQ-070)

async function externalAction(okMessage: string, fn: (c: Parameters<Parameters<typeof asUser>[1]>[0]) => Promise<unknown>): Promise<never> {
  const user = await currentUser();
  let target: string;
  try {
    await asUser(user, fn);
    target = withParam("/documents/external", "ok", okMessage);
  } catch (e) {
    target = withParam("/documents/external", "error", message(e));
  }
  redirect(target);
}

export async function registerExternalAction(form: FormData): Promise<void> {
  await externalAction(`Registered ${text(form, "identifier")}.`, (c) =>
    registerExternalDocument(c, {
      identifier: text(form, "identifier"),
      title: text(form, "title"),
      edition: text(form, "edition"),
      source: text(form, "source"),
      ownerUserId: text(form, "ownerUserId"),
      distribution: text(form, "distribution"),
      checkIntervalMonths: Number(text(form, "checkIntervalMonths")),
      lastChecked: text(form, "lastChecked"),
    }),
  );
}

export async function recordExternalCheckAction(form: FormData): Promise<void> {
  const outcome = text(form, "outcome") as "current" | "newer_edition";
  const newEdition = text(form, "newEdition");
  const note = text(form, "note");
  await externalAction("Check recorded.", (c) =>
    recordExternalCheck(c, {
      externalId: text(form, "externalId"),
      checkedOn: text(form, "checkedOn"),
      outcome,
      ...(newEdition ? { newEdition } : {}),
      ...(note ? { note } : {}),
    }),
  );
}

export async function withdrawExternalAction(form: FormData): Promise<void> {
  await externalAction("Withdrawn from the register.", (c) => withdrawExternalDocument(c, { externalId: text(form, "externalId"), reason: text(form, "reason") }));
}

// ---------------------------------------------------------------- retention (DOC-REQ-080, 081)

export async function setRetentionClassAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    await asUser(user, (c) =>
      setRetentionClass(c, verifierFor(user), {
        typeCode: text(form, "typeCode"),
        anchor: text(form, "anchor") as "effective" | "superseded",
        periodYears: Number(text(form, "periodYears")),
        reason: text(form, "reason"),
        credentials: { password: String(form.get("password") ?? "") },
      }),
    );
    target = withParam("/admin/retention", "ok", "Retention rule saved and applied.");
  } catch (e) {
    target = withParam("/admin/retention", "error", message(e));
  }
  redirect(target);
}

export async function disposeRevisionAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    await asUser(user, (c) =>
      disposeRevision(c, verifierFor(user), { revisionId: text(form, "revisionId"), reason: text(form, "reason"), credentials: { password: String(form.get("password") ?? "") } }),
    );
    target = withParam("/admin/retention", "ok", "Revision disposed (signed record kept).");
  } catch (e) {
    target = withParam("/admin/retention", "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- importing existing documents (DOC-REQ-016, 096, 097)

const fileBytes = async (form: FormData, name: string): Promise<Uint8Array | null> => {
  const f = form.get(name);
  return f instanceof Blob && f.size > 0 ? new Uint8Array(await f.arrayBuffer()) : null;
};

export async function importDocxIntoDraftAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    const bytes = await fileBytes(form, "docx");
    if (bytes === null) throw new Error("choose a Word (.docx) file");
    const r = await asUser(user, (c) => importDocxIntoDraft(c, { revisionId, bytes }));
    const notes = [
      `Filled ${r.filled.length} section${r.filled.length === 1 ? "" : "s"} from Word. Check every section before submitting.`,
      ...r.skipped.map((x) => `Skipped ${x.key}: ${x.error}`),
      ...(r.unmatched.length > 0 ? [`Text not placed (${r.unmatched.length}): ${r.unmatched.slice(0, 3).join(" | ")}`] : []),
    ];
    target = withParam(`/documents/${revisionId}`, "ok", notes.join("\n"));
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(target);
}

/** Accepted issues as lines "code: reason". */
const acceptedLines = (raw: string) =>
  Object.fromEntries(
    raw
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.includes(":"))
      .map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()]),
  );

export async function legacyImportAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const docx = await fileBytes(form, "docx");
    if (docx === null) throw new Error("choose the Word (.docx) file of the SOP");
    const scan = await fileBytes(form, "scan");
    const typeCode = text(form, "typeCode");
    const result = await asUser(user, async (c) => {
      const type = await c.query<{ template_key: string | null }>(`SELECT template_key FROM doc.document_type WHERE code = $1`, [typeCode]);
      const tpl = await c.query<{ sections: Parameters<typeof parseSopDocx>[1] }>(`SELECT sections FROM doc.template WHERE key = $1 ORDER BY version DESC LIMIT 1`, [type.rows[0]?.template_key ?? ""]);
      const parsed = parseSopDocx(docx, tpl.rows[0]?.sections ?? []);
      const department = text(form, "department") || parsed.header.docNumber?.split("-")[2] || null;
      const proposal = {
        typeCode,
        department,
        title: text(form, "title") || parsed.header.title || "Untitled",
        docNumber: text(form, "docNumber") || parsed.header.docNumber || "",
        current: { revisionNo: parsed.header.revisionNo ?? 0, effectiveDate: parsed.header.effectiveDate, revisionDueDate: parsed.header.revisionDueDate },
        history: parsed.history,
        sections: parsed.sections,
      };
      if (proposal.docNumber === "") throw new Error("no document number found in the Word header; enter it");
      if (text(form, "intent") === "check") {
        const issues = await checkLegacyImport(c, proposal, { hasSignedCopy: scan !== null });
        return { checked: issues, proposal, imported: null };
      }
      const imported = await importLegacyDocument(c, verifierFor(user), qms().files, {
        ...proposal,
        ...(scan === null ? {} : { legacyCopy: { fileName: `${proposal.docNumber} signed.pdf`, bytes: scan } }),
        acceptedIssues: acceptedLines(text(form, "accepted")),
        reason: text(form, "reason"),
        credentials: { password: String(form.get("password") ?? "") },
      });
      return { checked: null, proposal, imported };
    });
    if (result.imported !== null) {
      target = withParam(`/documents/${result.imported.revisionId}`, "ok", `Imported ${result.imported.docNumber} Rev ${String(result.proposal.current.revisionNo).padStart(2, "0")} as effective (migrated).`);
    } else {
      const p = result.proposal;
      const summary = `${p.docNumber} · Rev ${p.current.revisionNo} · effective ${p.current.effectiveDate ?? "?"} · ${Object.keys(p.sections).length} sections · ${p.history.length} history rows`;
      const issues = (result.checked ?? []).map((i) => `${i.code}${i.blocking ? " (must be fixed)" : ""}: ${i.message}`);
      target = withParam("/admin/import", issues.length === 0 ? "ok" : "error", [summary, ...(issues.length === 0 ? ["No issues found."] : ["Issues to fix or accept (write one line per code: reason):", ...issues])].join("\n"));
    }
  } catch (e) {
    target = withParam("/admin/import", "error", message(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- QMS scope (DOC-REQ-072)

export async function setQmsScopeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const lines = (name: string) => text(form, name).split("\n").map((l) => l.trim()).filter(Boolean);
  let target: string;
  try {
    const roles = lines("roles").map((l) => {
      const i = l.indexOf(":");
      if (i < 0) throw new Error(`"${l}": write jurisdiction: role`);
      return { jurisdiction: l.slice(0, i).trim(), role: l.slice(i + 1).trim() };
    });
    const clauses = lines("clauses").map((l) => {
      const [clause = "", status = "", justification] = l.split("|").map((p) => p.trim());
      const applicable = !/^not/i.test(status);
      return { clause, applicable, ...(justification ? { justification } : {}) };
    });
    const qm = text(form, "qualityManualDocumentId");
    const version = await asUser(user, (c) =>
      setQmsScope(c, verifierFor(user), {
        statement: text(form, "statement"),
        roles,
        clauses,
        ...(qm ? { qualityManualDocumentId: qm } : {}),
        reason: text(form, "reason"),
        credentials: { password: String(form.get("password") ?? "") },
      }),
    );
    target = withParam("/admin/scope", "ok", `QMS scope version ${version} saved.`);
  } catch (e) {
    target = withParam("/admin/scope", "error", message(e));
  }
  redirect(target);
}

/** DOC-REQ-071: parses "key | label | type | required | options" lines into a form schema and saves it on the draft. */
export async function setFormSchemaAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const revisionId = text(form, "revisionId");
  let target: string;
  try {
    const fields = text(form, "fields").split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
      const [key = "", label = "", type = "text", required = "", options = ""] = line.split("|").map((p) => p.trim());
      return {
        key,
        label,
        type,
        ...(/^req/i.test(required) ? { required: true } : {}),
        ...(type === "select" ? { options: options.split(";").map((o) => o.trim()).filter(Boolean) } : {}),
      };
    });
    await asUser(user, (c) => setFormSchema(c, { revisionId, schema: { fields } as Parameters<typeof setFormSchema>[1]["schema"] }));
    target = withParam(`/documents/${revisionId}`, "ok", `Saved ${fields.length} form field${fields.length === 1 ? "" : "s"}.`);
  } catch (e) {
    target = withParam(`/documents/${revisionId}`, "error", message(e));
  }
  redirect(`${target}#form-schema`);
}
