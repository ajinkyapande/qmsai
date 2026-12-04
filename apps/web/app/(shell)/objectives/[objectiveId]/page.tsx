import { getObjective } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { recordMeasurementAction, updateObjectiveAction } from "../../../policy-actions";
import { ObjectiveFieldInputs, PERIOD_LABEL, RatingBadge } from "../ui";

export const dynamic = "force-dynamic";

/** MGT-REQ-012, 013, 015: one objective with its values, corrections and changes. */
export default async function ObjectivePage({ params, searchParams }: { params: Promise<{ objectiveId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { objectiveId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => ({
    o: await getObjective(c, objectiveId),
    mayManage: await hasPermission(c, user.userId, "mgt.objective.manage"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const { o } = data;
  const mayRecord = o.active && (o.ownerUserId === user.userId || data.mayManage);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/objectives">← Quality objectives</Link></p>
          <h1><span className="docnum">{o.ref}</span> {o.statement}</h1>
          <p>
            {o.metric}: target {o.direction === "higher" ? "≥" : "≤"} {o.target} {o.unit} · {PERIOD_LABEL[o.period]} · {o.startDate} to {o.endDate} · owner {o.ownerName}
            {o.active ? "" : " · retired"}
          </p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Values</h2><RatingBadge rating={o.latest?.rating ?? null} /></div>
        {o.measurements.length === 0 ? <p className="muted">No values recorded yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Period</th><th>Value</th><th>Status</th><th>Recorded</th><th>Comment / correction reason</th></tr></thead>
            <tbody>
              {o.measurements.map((m, i) => (
                <tr key={i} className={m.current ? "" : "muted"}>
                  <td data-label="Period">{m.periodStart}</td>
                  <td data-label="Value">{m.current ? m.actual : <s>{m.actual}</s>} {o.unit}</td>
                  <td data-label="Status">{m.current ? <RatingBadge rating={m.rating} /> : "replaced"}</td>
                  <td data-label="Recorded">{m.recordedByName}<div className="muted small">{m.recordedAt.toISOString().slice(0, 10)}</div></td>
                  <td data-label="Comment">{[m.comment, m.reason ? `Correction: ${m.reason}` : null].filter(Boolean).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {mayRecord ? (
        <form action={recordMeasurementAction} className="card form">
          <div className="card-head"><h2>Record a value</h2><span className="muted small">a second value for the same period is a correction</span></div>
          <input type="hidden" name="objectiveId" value={o.objectiveId} />
          <div className="form-row">
            <label className="field">Period (first day)<input type="date" name="periodStart" required /></label>
            <label className="field">Value ({o.unit || "number"})<input type="number" step="any" name="actual" required /></label>
          </div>
          <label className="field">Comment<input name="comment" /></label>
          <label className="field">Reason (corrections only)<input name="reason" /></label>
          <button type="submit">Record value</button>
        </form>
      ) : null}
      {data.mayManage ? (
        <details className="card">
          <summary><strong>Change or retire this objective</strong></summary>
          <form action={updateObjectiveAction} className="form">
            <input type="hidden" name="objectiveId" value={o.objectiveId} />
            <ObjectiveFieldInputs users={data.users} value={o} />
            <label className="field">Status
              <select name="active" defaultValue={o.active ? "yes" : "no"}><option value="yes">Active</option><option value="no">Retired</option></select>
            </label>
            <label className="field">Reason for the change<input name="reason" required /></label>
            <button type="submit">Save changes</button>
          </form>
        </details>
      ) : null}
    </>
  );
}
