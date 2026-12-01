import { describe, expect, it } from "vitest";
import { consoleSender, notifierFor, resendSender, type EmailMessage } from "../src/index";

type Call = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init as RequestInit });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  return { calls, fetch: fetch as typeof globalThis.fetch };
}

const message: EmailMessage = { to: "ann@x.example", subject: "Hello", text: "Plain", html: "<p>Plain</p>" };

describe('@req("EMAIL-REQ-001") sending through Resend', () => {
  it("posts the message with the API key and sender", async () => {
    const f = fakeFetch(200, { id: "abc" });
    await resendSender({ apiKey: "re_test", from: "QMS <noreply@qms.example>", fetch: f.fetch })(message);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(f.calls[0]?.init.method).toBe("POST");
    expect(f.calls[0]?.init.headers).toEqual({ Authorization: "Bearer re_test", "Content-Type": "application/json" });
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({
      from: "QMS <noreply@qms.example>",
      to: ["ann@x.example"],
      subject: "Hello",
      text: "Plain",
      html: "<p>Plain</p>",
    });
  });

  it("throws with the provider's status and message so the kernel records a failed delivery", async () => {
    const denied = fakeFetch(403, { statusCode: 403, message: "You can only send testing emails to your own email address" });
    await expect(resendSender({ apiKey: "k", from: "f", fetch: denied.fetch })(message)).rejects.toThrow(
      "Resend 403: You can only send testing emails to your own email address",
    );
    const broken = async () => new Response("bad gateway", { status: 502 });
    await expect(resendSender({ apiKey: "k", from: "f", fetch: broken as typeof fetch })(message)).rejects.toThrow("Resend 502: bad gateway");
    const odd = fakeFetch(500, { error: "x" });
    await expect(resendSender({ apiKey: "k", from: "f", fetch: odd.fetch })(message)).rejects.toThrow('Resend 500: {"error":"x"}');
  });

  it("uses the global fetch when none is given", async () => {
    const original = globalThis.fetch;
    const f = fakeFetch(200, { id: "x" });
    globalThis.fetch = f.fetch;
    try {
      await resendSender({ apiKey: "k", from: "f" })(message);
    } finally {
      globalThis.fetch = original;
    }
    expect(f.calls).toHaveLength(1);
  });
});

describe('@req("EMAIL-REQ-002") notifications carry only a title and a link', () => {
  it("turns a kernel notification into a short mail with an absolute link and escaped HTML", async () => {
    const sent: EmailMessage[] = [];
    const notifier = notifierFor(async (m) => void sent.push(m), "https://qms.example/");
    await notifier.send({ email: "ann@x.example", title: "Approval request: check RGI-SOP-QA-001 Rev 00 <b>", link: "/documents/r1" });
    expect(sent).toHaveLength(1);
    const m = sent[0] as EmailMessage;
    expect(m.to).toBe("ann@x.example");
    expect(m.subject).toBe("Approval request: check RGI-SOP-QA-001 Rev 00 <b>");
    expect(m.text).toContain("https://qms.example/documents/r1");
    expect(m.html).toContain('href="https://qms.example/documents/r1"');
    expect(m.html).toContain("&lt;b&gt;");
    expect(m.html).not.toContain("<b>");
  });

  it("refuses links that leave the application", async () => {
    const notifier = notifierFor(async () => undefined, "https://qms.example");
    await expect(notifier.send({ email: "a@x.example", title: "t", link: "https://evil.example/x" })).rejects.toThrow(/must be a path/);
  });
});

describe('@req("EMAIL-REQ-003") local development without a provider', () => {
  it("prints the mail instead of sending it", async () => {
    const lines: string[] = [];
    await consoleSender((l) => lines.push(l))(message);
    expect(lines).toEqual(["[email] to ann@x.example: Hello\nPlain"]);
  });

  it("defaults to console.log", async () => {
    const original = console.log;
    const lines: unknown[] = [];
    console.log = (l: unknown) => void lines.push(l);
    try {
      await consoleSender()(message);
    } finally {
      console.log = original;
    }
    expect(lines).toHaveLength(1);
  });
});
