import { parameterTrend } from "@qms/eqp";
import Link from "next/link";
import { asUser, currentUser } from "../../../../lib/server";

export const dynamic = "force-dynamic";

const BADGE = { ok: "rag-green", alert: "rag-amber", action: "rag-red" } as const;

/** EQP-REQ-015: readings of one parameter over a period with its limits. */
export default async function TrendPage({ searchParams }: { searchParams: Promise<{ parameter?: string; from?: string; to?: string }> }) {
  const q = await searchParams;
  const to = q.to ?? new Date().toISOString().slice(0, 10);
  const from = q.from ?? new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const user = await currentUser();
  const t = await asUser(user, (c) => parameterTrend(c, { parameterKey: q.parameter ?? "", from, to }));
  const p = t.parameter;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/environment">← Work environment</Link></p>
          <h1>{p.areaName} · {p.name}</h1>
          <p>Alert {p.alertLow ?? "…"} – {p.alertHigh ?? "…"} · action {p.actionLow ?? "…"} – {p.actionHigh ?? "…"} {p.unit}</p>
        </div>
      </div>
      <form className="card form" method="get">
        <input type="hidden" name="parameter" value={p.key} />
        <div className="form-row">
          <label className="field">From<input type="date" name="from" defaultValue={from} /></label>
          <label className="field">To<input type="date" name="to" defaultValue={to} /></label>
        </div>
        <button type="submit" className="ghost">Show</button>
      </form>
      <div className="card">
        <div className="card-head"><h2>Readings</h2><span className="muted small">{t.readings.length} in the period · {t.readings.filter((r) => r.rating !== "ok").length} beyond a limit</span></div>
        {t.readings.length === 0 ? <p className="muted">No readings in this period.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Time (UTC)</th><th>Value</th><th>Source</th></tr></thead>
            <tbody>
              {t.readings.map((r) => (
                <tr key={r.readingId} className={r.corrected ? "muted" : ""}>
                  <td data-label="Time">{r.takenAt.toISOString().replace("T", " ").slice(0, 16)}</td>
                  <td data-label="Value"><span className={`badge ${BADGE[r.rating]}`}>{r.corrected ? <s>{r.value}</s> : r.value}</span>{r.corrected ? " corrected" : ""}</td>
                  <td data-label="Source">{r.sourceRef ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
