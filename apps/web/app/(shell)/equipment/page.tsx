import { listEquipment } from "@qms/eqp";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { registerEquipmentAction } from "../../equipment-actions";
import { FLAG, KIND } from "./labels";

export const dynamic = "force-dynamic";

/** EQP-REQ-002, 003, 008: the equipment register with colour status, and the register form. */
export default async function EquipmentPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    list: await listEquipment(c),
    mayManage: await hasPermission(c, user.userId, "eqp.equipment.manage"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const count = (f: string) => d.list.filter((e) => e.flag === f).length;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Equipment &amp; calibration</h1>
          <p>Equipment, measuring instruments, calibration and maintenance (ISO 13485 6.3, 7.6).</p>
        </div>
        {d.mayManage ? <a className="btn" href="#register">+ Register equipment</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <section className="kpis" aria-label="Equipment status">
        <div className="kpi good"><div className="value">{count("ok")}</div><div className="label">In service</div></div>
        <div className="kpi warn"><div className="value">{count("due_soon")}</div><div className="label">Due soon</div></div>
        <div className={`kpi ${count("overdue") > 0 ? "bad" : ""}`}><div className="value">{count("overdue")}</div><div className="label">Overdue</div></div>
        <div className={`kpi ${count("out_of_service") > 0 ? "bad" : ""}`}><div className="value">{count("out_of_service")}</div><div className="label">Out of service</div></div>
      </section>
      <div className="card">
        {d.list.length === 0 ? <p className="muted">No equipment registered.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Equipment</th><th>Location</th><th>Calibration due</th><th>Maintenance due</th><th>Status</th></tr></thead>
            <tbody>
              {d.list.map((e) => (
                <tr key={e.equipmentId}>
                  <td data-label="Number"><Link href={`/equipment/${e.equipmentId}`}>{e.number}</Link></td>
                  <td data-label="Equipment">{e.name}<div className="muted small">{KIND[e.kind]} · {e.responsibleName}</div></td>
                  <td data-label="Location">{e.location}</td>
                  <td data-label="Calibration due">{e.calibrationDue ?? "—"}</td>
                  <td data-label="Maintenance due">{e.maintenanceDue ?? "—"}</td>
                  <td data-label="Status"><span className={`badge ${FLAG[e.flag]?.badge}`}>{FLAG[e.flag]?.label}</span>{e.openAssessments > 0 ? <div className="muted small">impact assessment open</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayManage ? (
        <form action={registerEquipmentAction} className="card form" id="register">
          <div className="card-head"><h2>Register equipment</h2></div>
          <div className="form-row">
            <label className="field">Name<input name="name" required /></label>
            <label className="field">Kind<select name="kind" defaultValue="process">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Location<input name="location" required /></label>
            <label className="field">Responsible<select name="responsibleUserId">{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          </div>
          <div className="form-row">
            <label className="field">Manufacturer<input name="manufacturer" /></label>
            <label className="field">Model<input name="model" /></label>
            <label className="field">Serial number<input name="serial" /></label>
          </div>
          <div className="form-row">
            <label className="field">Range (instruments)<input name="range" /></label>
            <label className="field">Required accuracy (instruments)<input name="accuracy" /></label>
            <label className="field">Traceability<input name="traceability" /></label>
          </div>
          <div className="form-row">
            <label className="field">Calibration every (months)<input type="number" min="1" name="calibrationMonths" /></label>
            <label className="field">First calibration due<input type="date" name="calibrationDue" /></label>
            <label className="field">Maintenance every (months)<input type="number" min="1" name="maintenanceMonths" /></label>
            <label className="field">First maintenance due<input type="date" name="maintenanceDue" /></label>
          </div>
          <button type="submit">Register</button>
        </form>
      ) : null}
    </>
  );
}
