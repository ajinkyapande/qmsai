import { objectivesDashboard } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { configureObjectivesAction, defineObjectiveAction } from "../../policy-actions";
import { ObjectiveFieldInputs, PERIOD_LABEL, RatingBadge } from "./ui";

export const dynamic = "force-dynamic";

/** MGT-REQ-012, 014, 015: quality objectives dashboard, definition and rating rules. */
export default async function ObjectivesPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => ({
    objectives: await objectivesDashboard(c),
    mayManage: await hasPermission(c, user.userId, "mgt.objective.manage"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
    settings: (await c.query<{ amber: string | null; after: number | null; perm: string | null }>(`SELECT amber_band_percent AS amber, escalate_after_red AS after, escalate_to_permission AS perm FROM mgt.objective_settings`)).rows[0],
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Quality objectives</h1>
          <p>Measurable objectives against their targets (ISO 13485 5.4.1). Values are entered by their owners.</p>
        </div>
        {data.mayManage ? <a className="btn" href="#define">+ New objective</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        {data.objectives.length === 0 ? <p className="muted">No active objectives.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Ref</th><th>Objective</th><th>Target</th><th>Latest</th><th>Status</th><th>Trend</th><th>Owner</th></tr></thead>
            <tbody>
              {data.objectives.map((o) => (
                <tr key={o.objectiveId}>
                  <td data-label="Ref"><Link href={`/objectives/${o.objectiveId}`}>{o.ref}</Link></td>
                  <td data-label="Objective">{o.statement}<div className="muted small">{o.metric} · {PERIOD_LABEL[o.period]}</div></td>
                  <td data-label="Target">{o.direction === "higher" ? "≥" : "≤"} {o.target} {o.unit}</td>
                  <td data-label="Latest">{o.latest ? `${o.latest.actual} ${o.unit}` : "—"}{o.latest ? <div className="muted small">{o.latest.periodStart}</div> : null}</td>
                  <td data-label="Status"><RatingBadge rating={o.latest?.rating ?? null} /></td>
                  <td data-label="Trend"><span className="rag-trend" aria-label={o.trend.join(", ")}>{o.trend.map((t, i) => <span key={i} className={`dot rag-${t}`} />)}</span></td>
                  <td data-label="Owner">{o.ownerName}{o.department ? <div className="muted small">{o.department}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {data.mayManage ? (
        <>
          <form action={defineObjectiveAction} className="card form" id="define">
            <div className="card-head"><h2>New objective</h2></div>
            <label className="field">Reference (e.g. QO-2027-01)<input name="ref" required /></label>
            <ObjectiveFieldInputs users={data.users} />
            <button type="submit">Define objective</button>
          </form>
          <form action={configureObjectivesAction} className="card form">
            <div className="card-head"><h2>Rating rules</h2><span className="muted small">optional · leave empty to switch off</span></div>
            <div className="form-row">
              <label className="field">Amber band (% of target)<input name="amberBandPercent" type="number" step="any" min="0" defaultValue={data.settings?.amber ?? ""} /></label>
              <label className="field">Alert after N red periods in a row<input name="escalateAfterRedPeriods" type="number" min="1" defaultValue={data.settings?.after ?? ""} /></label>
              <label className="field">Alert holders of permission<input name="escalateToPermission" placeholder="e.g. mgt.policy.approve" defaultValue={data.settings?.perm ?? ""} /></label>
            </div>
            <button type="submit">Save rules</button>
          </form>
        </>
      ) : null}
    </>
  );
}
