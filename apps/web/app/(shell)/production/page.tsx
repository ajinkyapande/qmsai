import { listBatches } from "@qms/ops";
import { hasPermission, listLots } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { openBatchAction } from "../../production-actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { in_progress: "In progress", completed: "Completed — awaiting release", released: "Released", rejected: "Rejected", cancelled: "Cancelled" };
const LOT: Record<string, string> = { quarantine: "rag-amber", released: "rag-green", rejected: "rag-red" };

/** OPS-REQ-002, 009: batches, lots and the open form. */
export default async function ProductionPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    batches: await listBatches(c),
    lots: (await listLots(c)).slice(0, 30),
    mayOpen: await hasPermission(c, user.userId, "ops.batch.open"),
    products: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM ops.product ORDER BY name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Production &amp; traceability</h1>
          <p>Batch records, release and traceability (ISO 13485 7.5.1, 7.5.8, 7.5.9, 8.2.6).</p>
        </div>
        {d.mayOpen ? <a className="btn" href="#open">+ Open batch</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Batches</h2></div>
        {d.batches.length === 0 ? <p className="muted">No batches yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Batch / lot</th><th>Product</th><th>Steps</th><th>Deviations</th><th>Status</th></tr></thead>
            <tbody>
              {d.batches.map((b) => (
                <tr key={b.batchId}>
                  <td data-label="Batch"><Link href={`/production/${b.batchId}`}>{b.number}</Link><div className="muted small">{b.createdAt.toISOString().slice(0, 10)}</div></td>
                  <td data-label="Product">{b.productName}</td>
                  <td data-label="Steps">{b.stepsDone} / {b.stepsTotal}</td>
                  <td data-label="Deviations">{b.openDeviations > 0 ? <span className="badge rag-red">{b.openDeviations} open</span> : "—"}</td>
                  <td data-label="Status">{STATUS[b.status]}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <div className="card-head"><h2>Lots</h2><span className="muted small">status kept by the system for every module</span></div>
        {d.lots.length === 0 ? <p className="muted">No lots yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Lot</th><th>Item</th><th>Status</th><th>Holds</th></tr></thead>
            <tbody>
              {d.lots.map((l) => (
                <tr key={l.lotId}>
                  <td data-label="Lot">{l.lotNumber}</td>
                  <td data-label="Item">{l.item}<div className="muted small">{l.kind}</div></td>
                  <td data-label="Status"><span className={`badge ${LOT[l.status]}`}>{l.status}</span></td>
                  <td data-label="Holds">{l.activeHolds > 0 ? <span className="badge rag-red">{l.activeHolds} on hold</span> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayOpen ? (
        <form action={openBatchAction} className="card form" id="open">
          <div className="card-head"><h2>Open a batch</h2><span className="muted small">uses the product's current route</span></div>
          <div className="form-row">
            <label className="field">Product<select name="productCode">{d.products.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></label>
            <label className="field">Planned quantity<input type="number" min="1" step="any" name="plannedQuantity" required /></label>
            <label className="field">Unit<input name="unit" defaultValue="pcs" required /></label>
          </div>
          <button type="submit">Open batch</button>
        </form>
      ) : null}
    </>
  );
}
