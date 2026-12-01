import type { Notifier } from "@qms/kernel";

/** One e-mail, as handed to a provider. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends one e-mail or throws (so callers can record the failure and retry). */
export type SendEmail = (message: EmailMessage) => Promise<void>;

/**
 * Sends through the Resend HTTP API (EMAIL-REQ-001). `from` must use a domain verified in Resend; with the test sender
 * onboarding@resend.dev, Resend only delivers to the account owner's own address.
 */
export function resendSender(options: { apiKey: string; from: string; fetch?: typeof fetch }): SendEmail {
  return async (message) => {
    const doFetch = options.fetch ?? globalThis.fetch;
    const response = await doFetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: options.from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
    });
    if (response.ok) return;
    const raw = await response.text();
    let detail = raw;
    try {
      detail = (JSON.parse(raw) as { message?: string }).message ?? raw;
    } catch {
      // Not JSON: keep the raw text.
    }
    throw new Error(`Resend ${response.status}: ${detail}`);
  };
}

/** Prints mails instead of sending them: local development without a provider (EMAIL-REQ-003). */
export function consoleSender(log: (line: string) => void = console.log): SendEmail {
  return async (m) => log(`[email] to ${m.to}: ${m.subject}\n${m.text}`);
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A simple, readable mail: one sentence, one button, one link. Used for notifications and invitations. */
export function composeEmail(to: string, subject: string, intro: string, actionLabel: string, url: string): EmailMessage {
  const footer = "This is an automatic message from the QMS. Please do not reply.";
  return {
    to,
    subject,
    text: `${intro}\n\n${actionLabel}: ${url}\n\n${footer}`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1c2430">
<p>${escapeHtml(intro)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#2f5be7;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${escapeHtml(actionLabel)}</a></p>
<p style="font-size:12px;color:#6b7a8c">${escapeHtml(footer)}<br>${escapeHtml(url)}</p></div>`,
  };
}

/**
 * Kernel Notifier port over a SendEmail (EMAIL-REQ-002): the mail carries only the notification title and an absolute
 * link into the app, never record content (KER-REQ-176).
 */
export function notifierFor(send: SendEmail, appUrl: string): Notifier {
  return {
    async send(n) {
      if (!n.link.startsWith("/")) throw new Error(`notification link must be a path inside the app, got ${n.link}`);
      const url = new URL(n.link, appUrl).toString();
      await send(composeEmail(n.email, n.title, n.title, "Open in QMS", url));
    },
  };
}
