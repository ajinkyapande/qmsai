import { consignees, getBatch } from "@qms/ops";
import { getLot, hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { batchStepAction, deviationAction, dispatchAction, materialAction, stepAction } from "../../../production-actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { in_progress: "In progress", completed: "Completed — awaiting release", released: "Released", rejected: "Rejected", cancelled: "Cancelled" };
const range = (p: { min: number | null; max: number | null; unit: string }) => `${p.min ?? "…"}–${p.max ?? "…"}${p.unit ? ` ${p.unit}` : ""}`;

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** OPS-REQ-003..008: the batch record (DHR) with step entry, deviations, completion, release and dispatch. */
export default async function BatchPage({ params, searchParams }: { params: Promise<{ batchId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { batchId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => {
    const b = await getBatch(c, batchId);
    return {
      b,
      lot: await getLot(c, { lotId: b.lotId }),
      consignees: await consignees(c, b.number),
      mayRecord: await hasPermission(c, user.userId, "ops.batch.record"),
      mayResolve: await hasPermission(c, user.userId, "ops.deviation.resolve"),
      mayRelease: await hasPermission(c, user.userId, "ops.release"),
      mayOpen: await hasPermission(c, user.userId, "ops.batch.open"),
      mayDispatch: await hasPermission(c, user.userId, "ops.dispatch"),
    };
  });
  const { b } = d;
  const hidden = (action?: string) => (<><input type="hidden" name="batchId" value={b.batchId} />{action ? <input type="hidden" name="action" value={action} /> : null}</>);
  const today = new Date().toISOString().slice(0, 10);
  const openDev = b.deviations.filter((x) => x.resolvedAt === null);
  const step = b.nextStep;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/production">← Production</Link></p>
          <h1><span className="docnum">{b.number}</span> {b.productName}</h1>
          <p>{STATUS[b.status]} · route version {b.routeVersion} · planned {b.plannedQuantity} {b.unit} · lot {d.lot?.status}{d.lot?.holds.some((h) => h.liftedAt === null) ? " (on hold)" : ""}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />

      <div className="card">
        <div className="card-head"><h2>Batch record</h2><span className="muted small">{b.records.length} of {b.steps.length} steps</span></div>
        <div className="scroll-region"><table className="table">
          <thead><tr><th>#</th><th>Step</th><th>Values (acceptance range)</th><th>Equipment</th><th>Operator</th></tr></thead>
          <tbody>
            {b.steps.map((s, i) => {
              const r = b.records.find((x) => x.stepIndex === i);
              return (
                <tr key={s.key} className={r ? "" : "muted"}>
                  <td data-label="#">{i + 1}</td>
                  <td data-label="Step">{s.name}<div className="muted small">{s.kind === "check" ? "in-process check" : "operation"}{s.validatedItem ? ` · validated process ${s.validatedItem}` : ""}</div></td>
                  <td data-label="Values">{s.parameters.length === 0 ? "—" : s.parameters.map((p) => <div key={p.name}>{p.name}: <strong>{r ? r.values[p.name] : "…"}</strong> <span className="muted small">({range(p)})</span></div>)}</td>
                  <td data-label="Equipment">{r ? r.equipment.join(", ") || "—" : s.equipmentRequired ? "required" : "—"}</td>
                  <td data-label="Operator">{r ? <>{r.operatorName}<div className="muted small">{r.recordedAt.toISOString().replace("T", " ").slice(0, 16)}</div></> : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {step && d.mayRecord ? (
          <form action={stepAction} className="form">
            {hidden()}
            <input type="hidden" name="stepKey" value={step.key} />
            <h3>Record step {b.records.length + 1}: {step.name}</h3>
            <div className="form-row">
              {step.parameters.map((p) => <label key={p.name} className="field">{p.name} ({range(p)})<input type="number" step="any" name={`v:${p.name}`} required /></label>)}
              <label className="field">Equipment used{step.equipmentRequired ? " (required)" : ""}<input name="equipment" placeholder="RGI-EQ-001" required={step.equipmentRequired} /></label>
            </div>
            <label className="field">Notes<input name="notes" /></label>
            <Pw meaning={`Step performed — ${step.name}`} />
            <button type="submit">Sign step</button>
          </form>
        ) : null}
      </div>

      {b.deviations.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>Deviations</h2><span className="muted small">{openDev.length} open</span></div>
          <ul className="timeline">
            {b.deviations.map((x) => (
              <li key={x.deviationId}>
                <strong>{x.parameter} = {x.value}</strong> (acceptance {x.rangeText}) in step {x.stepKey}
                {x.resolvedAt ? <div className="small">Resolved: {x.decision} · {x.ncrRef}</div> : d.mayResolve ? (
                  <form action={deviationAction} className="form">
                    {hidden()}
                    <input type="hidden" name="deviationId" value={x.deviationId} />
                    <div className="form-row" style={{ gridTemplateColumns: "2fr 1fr auto" }}>
                      <input name="decision" placeholder="Decision" aria-label="Decision" required />
                      <input name="ncrRef" placeholder="RGI-NCR-…" aria-label="NCR number" required />
                      <button type="submit" className="ghost">Resolve</button>
                    </div>
                  </form>
                ) : <div className="small muted">waiting for QA</div>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head"><h2>Materials used</h2></div>
        {b.materials.length === 0 ? <p className="muted">None recorded.</p> : <ul className="timeline">{b.materials.map((m, i) => <li key={i}>{m.materialLot} · {m.item} · {m.quantity} {m.unit}</li>)}</ul>}
        {(b.status === "in_progress" || b.status === "completed") && d.mayRecord ? (
          <form action={materialAction} className="form">
            {hidden()}
            <div className="form-row">
              <label className="field">Material lot<input name="materialLot" required /></label>
              <label className="field">Item<input name="item" required /></label>
              <label className="field">Quantity<input type="number" step="any" min="0" name="quantity" required /></label>
              <label className="field">Unit<input name="unit" defaultValue="kg" required /></label>
            </div>
            <button type="submit" className="ghost">Record material</button>
          </form>
        ) : null}
      </div>

      {b.status === "in_progress" && !step && d.mayRecord ? (
        <form action={batchStepAction} className="card form">
          {hidden("complete")}
          <div className="card-head"><h2>Complete the batch</h2></div>
          <div className="form-row">
            <label className="field">Produced ({b.unit})<input type="number" step="any" min="0" name="producedQuantity" required /></label>
            <label className="field">Rejected ({b.unit})<input type="number" step="any" min="0" name="rejectedQuantity" required defaultValue="0" /></label>
          </div>
          <button type="submit">Complete batch</button>
        </form>
      ) : null}

      {b.status === "completed" && d.mayRelease ? (
        <div className="card">
          <div className="card-head"><h2>QA release</h2><span className="muted small">produced {b.producedQuantity}, rejected {b.rejectedQuantity} {b.unit}</span></div>
          <form action={batchStepAction} className="form">{hidden("release")}<Pw meaning="Batch released" /><button type="submit">Release batch</button></form>
          <details><summary className="small">Reject</summary><form action={batchStepAction} className="form">{hidden("reject")}<label className="field">Reason<input name="reason" required /></label><Pw meaning="Batch rejected" /><button type="submit" className="ghost">Reject batch</button></form></details>
        </div>
      ) : null}
      {b.decidedAt ? <div className="card"><p>{STATUS[b.status]} by <strong>{b.decidedByName}</strong> on {b.decidedAt.toISOString().slice(0, 10)}{b.decisionReason ? ` — ${b.decisionReason}` : ""}</p></div> : null}

      {b.status === "released" ? (
        <div className="card">
          <div className="card-head"><h2>Dispatches</h2><span className="muted small">{b.dispatches.reduce((s, x) => s + x.quantity, 0)} of {b.producedQuantity} {b.unit} shipped</span></div>
          {d.consignees.length === 0 ? <p className="muted">Not shipped yet.</p> : (
            <div className="scroll-region"><table className="table">
              <thead><tr><th>Customer</th><th>Quantity</th><th>Last shipped</th></tr></thead>
              <tbody>{d.consignees.map((x) => <tr key={x.customer}><td data-label="Customer">{x.customer}</td><td data-label="Quantity">{x.quantity} {b.unit}</td><td data-label="Last shipped">{x.lastShippedOn}</td></tr>)}</tbody>
            </table></div>
          )}
          {d.mayDispatch ? (
            <form action={dispatchAction} className="form">
              {hidden()}
              <div className="form-row">
                <label className="field">Customer<input name="customer" required /></label>
                <label className="field">Quantity<input type="number" step="any" min="0" name="quantity" required /></label>
                <label className="field">Shipped on<input type="date" name="shippedOn" required defaultValue={today} /></label>
                <label className="field">Invoice / delivery note<input name="documentRef" /></label>
              </div>
              <button type="submit">Record dispatch</button>
            </form>
          ) : null}
        </div>
      ) : null}

      {b.status === "in_progress" && d.mayOpen ? (
        <details className="card"><summary className="small">Cancel this batch</summary><form action={batchStepAction} className="form">{hidden("cancel")}<label className="field">Reason<input name="reason" required /></label><button type="submit" className="ghost">Cancel batch</button></form></details>
      ) : null}
    </>
  );
}
