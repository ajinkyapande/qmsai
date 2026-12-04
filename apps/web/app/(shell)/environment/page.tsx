import { listAreas, listExcursions } from "@qms/eqp";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { entryCheckAction, readingAction } from "../../environment-actions";

export const dynamic = "force-dynamic";

const lim = (low: number | null, high: number | null) => (low === null && high === null ? "—" : `${low ?? "…"} – ${high ?? "…"}`);
const BADGE = { ok: "rag-green", alert: "rag-amber", action: "rag-red" } as const;

/** EQP-REQ-010..015: areas, latest readings, reading and entry-check forms, excursion log. */
export default async function EnvironmentPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({ areas: await listAreas(c), excursions: await listExcursions(c), mayMonitor: await hasPermission(c, user.userId, "eqp.monitor") }));
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const open = d.excursions.filter((x) => x.disposedAt === null);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Work environment</h1>
          <p>Cleanroom and controlled-area monitoring, excursions and entry checks (ISO 13485 6.4).</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      {open.length > 0 ? <div className="alert error" role="status">{open.length} excursion(s) waiting for disposition.</div> : null}
      {d.areas.length === 0 ? <div className="card"><p className="muted">No monitored areas are set up.</p></div> : d.areas.map((a) => (
        <div key={a.key} className="card">
          <div className="card-head"><h2>{a.name}</h2>{a.classification ? <span className="chip">{a.classification}</span> : null}</div>
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Parameter</th><th>Alert limits</th><th>Action limits</th><th>Latest</th><th></th></tr></thead>
            <tbody>
              {a.parameters.map((p) => (
                <tr key={p.key}>
                  <td data-label="Parameter">{p.name}{p.unit ? <span className="muted small"> ({p.unit})</span> : null}</td>
                  <td data-label="Alert">{lim(p.alertLow, p.alertHigh)}</td>
                  <td data-label="Action">{lim(p.actionLow, p.actionHigh)}</td>
                  <td data-label="Latest">{p.latest ? <><span className={`badge ${BADGE[p.latest.rating]}`}>{p.latest.value}</span> <span className="muted small">{p.latest.takenAt.toISOString().replace("T", " ").slice(0, 16)}</span></> : "—"}</td>
                  <td data-label=""><Link href={`/environment/trend?parameter=${p.key}`} className="small">Trend →</Link></td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {d.mayMonitor && a.parameters.length > 0 ? (
            <form action={readingAction} className="form">
              <div className="form-row">
                <label className="field">Parameter<select name="parameterKey">{a.parameters.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
                <label className="field">Value<input type="number" step="any" name="value" required /></label>
                <label className="field">Time<input type="datetime-local" name="takenAt" required defaultValue={now} /></label>
                <label className="field">Lab report / logger (optional)<input name="sourceRef" /></label>
              </div>
              <button type="submit">Record reading</button>
            </form>
          ) : null}
          {d.mayMonitor && a.checklist.length > 0 ? (
            <details>
              <summary className="small">Entry check (gowning / health)</summary>
              <form action={entryCheckAction} className="form">
                <input type="hidden" name="areaKey" value={a.key} />
                <label className="field">Person entering<input name="person" required /></label>
                {a.checklist.map((q) => <label key={q} className="field">{q}<select name={`q:${q}`} defaultValue="yes"><option value="yes">Yes</option><option value="no">No</option></select></label>)}
                <button type="submit">Record entry check</button>
              </form>
            </details>
          ) : null}
          {a.recentEntries.length > 0 ? <p className="small muted">Recent entries: {a.recentEntries.map((e) => `${e.person} ${e.admitted ? "✓" : "✗ refused"}`).join(" · ")}</p> : null}
        </div>
      ))}
      <div className="card">
        <div className="card-head"><h2>Excursions</h2></div>
        {d.excursions.length === 0 ? <p className="muted">No excursions.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>When</th><th>Area / parameter</th><th>Value</th><th>Level</th><th>Status</th></tr></thead>
            <tbody>
              {d.excursions.map((x) => (
                <tr key={x.excursionId}>
                  <td data-label="When"><Link href={`/environment/excursions/${x.excursionId}`}>{x.takenAt.toISOString().replace("T", " ").slice(0, 16)}</Link></td>
                  <td data-label="Parameter">{x.areaName} · {x.parameterName}</td>
                  <td data-label="Value">{x.value} {x.unit}</td>
                  <td data-label="Level"><span className={`badge ${x.level === "action" ? "rag-red" : "rag-amber"}`}>{x.level}</span></td>
                  <td data-label="Status">{x.disposedAt ? `Disposed${x.ncrRef ? ` · ${x.ncrRef}` : ""}` : "Open"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
