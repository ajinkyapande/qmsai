"use server";
// PROTOTYPE server actions for complaints and regulatory reports (CUS): parse forms, call @qms/cus, redirect.
import { actOnComplaint, actOnNotice, actOnReport, addRecipient, getNotice, decideReportability, logComplaint, raiseNotice, recordAcknowledgement, recordAuthorityNotification, recordCustomerResponse, recordFsca, removeRecipient, type ComplaintActionInput, type NoticeAction, type ReportActionInput } from "@qms/cus";
import { consignees } from "@qms/ops";
import { redirect } from "next/navigation";
import { afterAction, asUser, currentUser, qms, verifierFor } from "../lib/server";
import { errorQuery } from "../lib/errors";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => (text(f, k) === "" ? undefined : text(f, k));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)); // translated once, when the address is built
const withParam = (path: string, key: string, value: string) => (key === "error" ? `${path}?${errorQuery(value)}` : `${path}?${key}=${encodeURIComponent(value)}`);
const credentials = (f: FormData) => ({ password: String(f.get("password") ?? "") });
/** Drops undefined fields (the packages use exact optional properties). */
const clean = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };

async function on(path: string, okText: string, fn: () => Promise<string | null>): Promise<never> {
  let target: string;
  try {
    const refused = await fn();
    target = withParam(path, refused === null ? "ok" : "error", refused ?? okText);
    if (refused === null) await afterAction();
  } catch (e) {
    target = withParam(path, "error", message(e));
  }
  redirect(target);
}

export async function logComplaintAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      logComplaint(c, clean({
        channel: text(form, "channel") as "email",
        customer: text(form, "customer"),
        product: text(form, "product"),
        lotRef: opt(form, "lotRef"),
        description: text(form, "description"),
        occurredOn: opt(form, "occurredOn"),
        awareOn: text(form, "awareOn"),
      })),
    );
    await afterAction();
    target = withParam(`/complaints/${r.complaintId}`, "ok", `Logged ${r.number}. QA and regulatory affairs have been notified.`);
  } catch (e) {
    target = withParam("/complaints", "error", message(e));
  }
  redirect(target);
}

export async function complaintStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const complaintId = text(form, "complaintId");
  const action = text(form, "action");
  const input: ComplaintActionInput =
    action === "investigate"
      ? clean({ action, investigated: text(form, "investigated") === "yes", note: opt(form, "note"), rcaMethod: opt(form, "rcaMethod") as "5_why" | undefined, rootCause: opt(form, "rootCause"), externalParty: opt(form, "externalParty"), capaRef: opt(form, "capaRef") })
      : action === "cancel"
        ? { action, reason: text(form, "reason") }
        : { action: "close" };
  await on(`/complaints/${complaintId}`, { investigate: "Investigation signed.", close: "Complaint closed.", cancel: "Complaint cancelled." }[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) => actOnComplaint(c, { gates: qms().gates, verifier: verifierFor(user) }, { complaintId, ...input, ...(action === "cancel" ? {} : { signature: { credentials: credentials(form) } }) }));
    return r.ok ? null : r.message;
  });
}

export async function reportabilityAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const complaintId = text(form, "complaintId");
  const path = `/complaints/${complaintId}`;
  const answers: Record<string, boolean> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("q_")) answers[k.slice(2)] = String(v) === "yes";
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      decideReportability(c, verifierFor(user), {
        complaintId,
        answers,
        reportable: text(form, "reportable") === "yes",
        rationale: text(form, "rationale"),
        reportTypes: form.getAll("reportTypes").map(String),
        credentials: credentials(form),
      }),
    );
    if (r.ok) {
      await afterAction();
      target = withParam(path, "ok", r.reports.length > 0 ? `Decision signed: reportable. Reports created: ${r.reports.join(", ")}.` : "Decision signed: not reportable.");
    } else {
      target = withParam(path, "error", r.message);
    }
  } catch (e) {
    target = withParam(path, "error", message(e));
  }
  redirect(target);
}

export async function customerResponseAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const complaintId = text(form, "complaintId");
  await on(`/complaints/${complaintId}`, "Response recorded.", async () => {
    await asUser(user, (c) => recordCustomerResponse(c, { complaintId, respondedOn: text(form, "respondedOn"), summary: text(form, "summary") }));
    return null;
  });
}

export async function reportStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reportId = text(form, "reportId");
  const action = text(form, "action");
  const input: ReportActionInput =
    action === "submit"
      ? { action, submittedOn: text(form, "submittedOn"), authorityRef: text(form, "authorityRef"), proof: text(form, "proof") }
      : action === "acknowledge"
        ? { action, acknowledgedOn: text(form, "acknowledgedOn") }
        : { action: "close" };
  const signed = action !== "acknowledge";
  await on(`/complaints/reports/${reportId}`, { submit: "Report submitted.", acknowledge: "Acknowledgement recorded.", close: "Report closed." }[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) => actOnReport(c, { gates: qms().gates, verifier: verifierFor(user) }, { reportId, ...input, ...(signed ? { signature: { credentials: credentials(form) } } : {}) }));
    return r.ok ? null : r.message;
  });
}

export async function fscaAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const reportId = text(form, "reportId");
  await on(`/complaints/reports/${reportId}`, "Field safety corrective action recorded.", async () => {
    await asUser(user, (c) => recordFsca(c, { reportId, fsca: text(form, "fsca") }));
    return null;
  });
}

export async function raiseNoticeAction(form: FormData): Promise<void> {
  const user = await currentUser();
  let target: string;
  try {
    const r = await asUser(user, (c) =>
      raiseNotice(c, clean({
        kind: text(form, "kind") as "recall",
        reason: text(form, "reason"),
        products: text(form, "products"),
        lots: text(form, "lots").split(",").map((x) => x.trim()).filter(Boolean),
        customerAction: text(form, "customerAction"),
        complaintRef: opt(form, "complaintRef"),
      })),
    );
    await afterAction();
    target = withParam(`/notices/${r.noticeId}`, "ok", `Raised ${r.number}. Add the distribution list, then ask for approval.`);
  } catch (e) {
    target = withParam("/notices", "error", message(e));
  }
  redirect(target);
}

export async function recipientAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const noticeId = text(form, "noticeId");
  const remove = opt(form, "removeId");
  await on(`/notices/${noticeId}`, remove ? "Recipient removed." : "Recipient added.", async () => {
    if (remove) await asUser(user, (c) => removeRecipient(c, { recipientId: remove }));
    else await asUser(user, (c) => addRecipient(c, clean({ noticeId, customer: text(form, "customer"), contact: text(form, "contact"), quantity: opt(form, "quantity") })));
    return null;
  });
}

export async function acknowledgementAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const noticeId = text(form, "noticeId");
  await on(`/notices/${noticeId}`, "Recorded.", async () => {
    await asUser(user, (c) => recordAcknowledgement(c, clean({ recipientId: text(form, "recipientId"), acknowledgedOn: opt(form, "acknowledgedOn"), response: opt(form, "response"), justification: opt(form, "justification") })));
    return null;
  });
}

export async function authorityAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const noticeId = text(form, "noticeId");
  await on(`/notices/${noticeId}`, "Authority notification recorded.", async () => {
    await asUser(user, (c) => recordAuthorityNotification(c, { noticeId, authority: text(form, "authority"), notifiedOn: text(form, "notifiedOn"), reference: text(form, "reference") }));
    return null;
  });
}

export async function noticeStepAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const noticeId = text(form, "noticeId");
  const action = text(form, "action") as NoticeAction;
  await on(`/notices/${noticeId}`, { approve: "Notice approved.", issue: "Notice issued.", close: "Notice closed.", cancel: "Notice cancelled." }[action] ?? "Done.", async () => {
    const r = await asUser(user, (c) =>
      actOnNotice(c, { gates: qms().gates, verifier: verifierFor(user) }, clean({ noticeId, action, signature: action === "cancel" ? undefined : { credentials: credentials(form) }, reason: opt(form, "reason"), issuedOn: opt(form, "issuedOn"), effectiveness: opt(form, "effectiveness") })),
    );
    return r.ok ? null : r.message;
  });
}

/**
 * Fills a draft notice's distribution list from traceability (CUS-REQ-011; OPS-REQ-008): every customer that received
 * one of the notice's lots, with the quantity supplied. Customers already on the list are skipped. The app does this
 * because only the app may combine the customer and production modules.
 */
export async function fillFromTraceabilityAction(form: FormData): Promise<void> {
  const user = await currentUser();
  const noticeId = text(form, "noticeId");
  let target: string;
  try {
    const added = await asUser(user, async (c) => {
      const n = await getNotice(c, noticeId);
      const have = new Set(n.recipients.map((r) => r.customer));
      let count = 0;
      for (const lot of n.lots) {
        for (const x of await consignees(c, lot)) {
          if (have.has(x.customer)) continue;
          have.add(x.customer);
          await addRecipient(c, { noticeId, customer: x.customer, contact: "to be completed (see dispatch records)", quantity: `${x.quantity} (lot ${lot})` });
          count += 1;
        }
      }
      return count;
    });
    await afterAction();
    target = withParam(`/notices/${noticeId}`, added > 0 ? "ok" : "error", added > 0 ? `${added} customer(s) added from traceability. Complete their contact details.` : "No dispatches found for the notice's lots, or all customers are already listed.");
  } catch (e) {
    target = withParam(`/notices/${noticeId}`, "error", message(e));
  }
  redirect(target);
}
