import { equipmentHistory, getEquipment } from "@qms/eqp";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { calibrationAction, equipmentStepAction, impactAction, maintenanceAction, scheduleAction } from "../../../equipment-actions";
import { KIND, STATUS } from "../labels";

export const dynamic = "force-dynamic";

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** EQP-REQ-003..008: one piece of equipment with schedule, calibration, maintenance, assessments, status and history. */
export default async function EquipmentItemPage({ params, searchParams }: { params: Promise<{ equipmentId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { equipmentId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    e: await getEquipment(c, equipmentId),
    history: await equipmentHistory(c, equipmentId),
    mayManage: await hasPermission(c, user.userId, "eqp.equipment.manage"),
    mayCalibrate: await hasPermission(c, user.userId, "eqp.calibrate"),
    mayMaintain: await hasPermission(c, user.userId, "eqp.maintain"),
    mayAssess: await hasPermission(c, user.userId, "eqp.impact.assess"),
  }));
  const { e } = d;
  const active = e.status !== "retired";
  const open = e.assessments.find((a) => a.assessedAt === null);
  const hidden = <input type="hidden" name="equipmentId" value={e.equipmentId} />;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/equipment">← Equipment</Link></p>
          <h1><span className="docnum">{e.number}</span> {e.name}</h1>
          <p><span className={`badge ${e.status === "in_service" ? "rag-green" : e.status === "retired" ? "draft" : "rag-red"}`}>{STATUS[e.status]}</span> · {KIND[e.kind]} · {e.location} · responsible {e.responsibleName}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Manufacturer / model / serial</dt><dd>{[e.manufacturer, e.model, e.serial].filter(Boolean).join(" · ") || "—"}</dd>
          {e.kind === "measuring" ? (<><dt>Range / accuracy</dt><dd>{e.range} · {e.accuracy}</dd><dt>Traceability</dt><dd>{e.traceability ?? "—"}</dd></>) : null}
          <dt>Calibration</dt><dd>{e.calibrationMonths ? `every ${e.calibrationMonths} months · next due ${e.calibrationDue}` : "not required"}</dd>
          <dt>Maintenance</dt><dd>{e.maintenanceMonths ? `every ${e.maintenanceMonths} months · next due ${e.maintenanceDue}` : "no plan"}</dd>
        </dl>
        {d.mayManage && active ? (
          <details>
            <summary className="small">Change the schedule</summary>
            <form action={scheduleAction} className="form">
              {hidden}
              <div className="form-row">
                <label className="field">Calibration every (months)<input type="number" min="1" name="calibrationMonths" defaultValue={e.calibrationMonths ?? ""} /></label>
                <label className="field">Next calibration due<input type="date" name="calibrationDue" defaultValue={e.calibrationDue ?? ""} /></label>
                <label className="field">Maintenance every (months)<input type="number" min="1" name="maintenanceMonths" defaultValue={e.maintenanceMonths ?? ""} /></label>
                <label className="field">Next maintenance due<input type="date" name="maintenanceDue" defaultValue={e.maintenanceDue ?? ""} /></label>
              </div>
              <label className="field">Reason<input name="reason" required /></label>
              <button type="submit">Save schedule</button>
            </form>
          </details>
        ) : null}
      </div>

      {open && d.mayAssess ? (
        <form action={impactAction} className="card form">
          <div className="card-head"><h2>Impact assessment — validity of previous results</h2><span className="badge rag-red">{open.trigger === "out_of_tolerance" ? "found out of tolerance" : "overdue instrument"}</span></div>
          {hidden}
          <input type="hidden" name="assessmentId" value={open.assessmentId} />
          <div className="form-row">
            <label className="field">Period from<input type="date" name="periodFrom" required defaultValue={e.calibrations[1]?.performedOn ?? ""} /></label>
            <label className="field">Period to<input type="date" name="periodTo" required defaultValue={today} /></label>
            <label className="field">NCR number<input name="ncrRef" placeholder="RGI-NCR-…" /></label>
          </div>
          <label className="field">Product / lots affected<textarea name="affected" rows={2} required /></label>
          <label className="field">Conclusion on earlier results<textarea name="conclusion" rows={2} required /></label>
          <Pw meaning="Impact assessed — validity of previous results" />
          <button type="submit">Sign assessment</button>
        </form>
      ) : null}

      <div className="card">
        <div className="card-head"><h2>Calibrations</h2></div>
        {e.calibrations.length === 0 ? <p className="muted">No calibration recorded.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Date</th><th>Provider / certificate</th><th>As found</th><th>As left</th><th>Recorded by</th></tr></thead>
            <tbody>
              {e.calibrations.map((c) => (
                <tr key={c.calibrationId}>
                  <td data-label="Date">{c.performedOn}</td>
                  <td data-label="Provider">{c.provider}<div className="muted small">{c.certificateRef}</div></td>
                  <td data-label="As found"><span className={`badge ${c.asFoundOk ? "rag-green" : "rag-red"}`}>{c.asFoundOk ? "Within tolerance" : "Out of tolerance"}</span></td>
                  <td data-label="As left">{c.asLeft}{c.notes ? <div className="muted small">{c.notes}</div> : null}</td>
                  <td data-label="Recorded by">{c.recordedByName}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {d.mayCalibrate && active ? (
          <details>
            <summary className="small">Record a calibration</summary>
            <form action={calibrationAction} className="form">
              {hidden}
              <div className="form-row">
                <label className="field">Date<input type="date" name="performedOn" required defaultValue={today} /></label>
                <label className="field">Provider (lab or in-house)<input name="provider" required /></label>
                <label className="field">Certificate reference<input name="certificateRef" required /></label>
              </div>
              <label className="field">As found<select name="asFoundOk" defaultValue="yes"><option value="yes">Within tolerance</option><option value="no">Out of tolerance</option></select></label>
              <label className="field">As left (result after adjustment)<input name="asLeft" required /></label>
              <label className="field">Notes<input name="notes" /></label>
              <Pw meaning="Calibration recorded" />
              <button type="submit">Sign calibration</button>
            </form>
          </details>
        ) : null}
      </div>

      <div className="card">
        <div className="card-head"><h2>Maintenance &amp; breakdowns</h2></div>
        {e.maintenance.length === 0 ? <p className="muted">No maintenance recorded.</p> : (
          <ul className="timeline">
            {e.maintenance.map((m, i) => (
              <li key={i}>
                <strong>{m.kind === "breakdown" ? "Breakdown" : "Preventive maintenance"}</strong>: {m.description}
                {m.rootCause ? <div className="small">Root cause: {m.rootCause} · Impact on product: {m.productImpact}</div> : null}
                <div className="when">{m.performedOn} · {m.recordedByName}</div>
              </li>
            ))}
          </ul>
        )}
        {d.mayMaintain && active ? (
          <details>
            <summary className="small">Record maintenance or a breakdown</summary>
            <form action={maintenanceAction} className="form">
              {hidden}
              <div className="form-row">
                <label className="field">Kind<select name="kind" defaultValue="preventive"><option value="preventive">Preventive maintenance</option><option value="breakdown">Breakdown</option></select></label>
                <label className="field">Date<input type="date" name="performedOn" required defaultValue={today} /></label>
              </div>
              <label className="field">Work done / what happened<textarea name="description" rows={2} required /></label>
              <label className="field">Root cause (breakdown)<input name="rootCause" /></label>
              <label className="field">Impact on product (breakdown)<input name="productImpact" /></label>
              <button type="submit">Record</button>
            </form>
          </details>
        ) : null}
      </div>

      {e.assessments.some((a) => a.assessedAt !== null) ? (
        <div className="card">
          <div className="card-head"><h2>Impact assessments</h2></div>
          <ul className="timeline">
            {e.assessments.filter((a) => a.assessedAt !== null).map((a) => (
              <li key={a.assessmentId}>
                {a.trigger === "out_of_tolerance" ? "Out of tolerance" : "Overdue"} · {a.periodFrom} to {a.periodTo}: {a.affected}
                <div className="small"><strong>Conclusion:</strong> {a.conclusion}{a.ncrRef ? ` · ${a.ncrRef}` : ""}</div>
                <div className="when">signed by {a.assessedByName}</div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {active && (d.mayManage || d.mayAssess) ? (
        <div className="card">
          <div className="card-head"><h2>Status</h2></div>
          {e.status === "in_service" && d.mayManage ? (
            <form action={equipmentStepAction} className="form">{hidden}<input type="hidden" name="action" value="remove" /><label className="field">Reason to take out of service<input name="reason" required /></label><button type="submit" className="ghost">Take out of service</button></form>
          ) : null}
          {e.status === "out_of_service" && d.mayManage ? (
            <form action={equipmentStepAction} className="form">{hidden}<input type="hidden" name="action" value="return" /><Pw meaning="Returned to service" /><button type="submit">Return to service</button></form>
          ) : null}
          {d.mayAssess && !open && e.kind === "measuring" ? (
            <form action={impactAction} className="form">{hidden}<button type="submit" className="ghost">Open an impact assessment (overdue instrument used)</button></form>
          ) : null}
          {d.mayManage ? (
            <details><summary className="small">Retire</summary><form action={equipmentStepAction} className="form">{hidden}<input type="hidden" name="action" value="retire" /><label className="field">Reason<input name="reason" required /></label><button type="submit" className="ghost">Retire equipment</button></form></details>
          ) : null}
        </div>
      ) : null}

      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">{d.history.map((h, i) => <li key={i}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}{h.reason ? ` · ${h.reason}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>)}</ul>
      </details>
    </>
  );
}
