import type { ReactNode } from "react";

export const metadata = { title: "QMS — local prototype" };

const css = `
  :root { color-scheme: light dark; --fg:#1d1d1f; --bg:#fafafa; --card:#fff; --muted:#666; --line:#ddd; --accent:#0b5cad; --bad:#b3261e; --ok:#1e7b34; }
  @media (prefers-color-scheme: dark) { :root { --fg:#eee; --bg:#151515; --card:#1f1f1f; --muted:#aaa; --line:#333; --accent:#6aa8ff; --bad:#ff8a80; --ok:#7bd88f; } }
  * { box-sizing: border-box; }
  body { margin:0; font: 15px/1.5 system-ui, sans-serif; color: var(--fg); background: var(--bg); }
  header { padding: 10px 20px; border-bottom: 1px solid var(--line); background: var(--card); display:flex; gap:16px; align-items:center; }
  header .tag { font-size: 12px; color: var(--bad); border:1px solid var(--bad); border-radius: 4px; padding: 0 6px; }
  main { max-width: 1100px; margin: 0 auto; padding: 20px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  table { width:100%; border-collapse: collapse; } th, td { text-align:left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  input, select, textarea, button { font: inherit; padding: 6px 8px; border:1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--fg); }
  textarea { width:100%; min-height: 70px; } button { cursor:pointer; background: var(--accent); color:#fff; border:none; }
  button.secondary { background: transparent; color: var(--accent); border:1px solid var(--accent); }
  .row { display:flex; gap: 8px; flex-wrap: wrap; align-items: end; } .row label { display:flex; flex-direction:column; font-size: 13px; color: var(--muted); }
  .error { color: var(--bad); border:1px solid var(--bad); padding: 8px 12px; border-radius:6px; margin-bottom: 12px; white-space: pre-wrap; }
  .ok { color: var(--ok); border:1px solid var(--ok); padding: 8px 12px; border-radius:6px; margin-bottom: 12px; }
  .muted { color: var(--muted); font-size: 13px; } .status { font-weight: 600; text-transform: uppercase; font-size: 12px; letter-spacing: .04em; }
  a { color: var(--accent); }
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <style>{css}</style>
        <header>
          <strong>
            <a href="/">QMS</a>
          </strong>
          <span>Document control</span>
          <span className="tag">LOCAL PROTOTYPE — demo data only</span>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
