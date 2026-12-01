import { getExcursion } from "@qms/eqp";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../../components/ui";
import { asUser, currentUser } from "../../../../../lib/server";
import { excursionAction } from "../../../../environment-actions";

export const dynamic = "force-dynamic";

/** EQP-REQ-013: one excursion and its signed disposition. */
export default async function ExcursionPage({ params, searchParams }: { params: Promise<{ excursionId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { excursionId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({ x: await getExcursion(c, excursionId), mayDispose: await hasPermission(c, user.userId, "eqp.excursion.disposition") }));
  const { x } = d;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/environment">← Work environment</Link></p>
          <h1>{x.level === "action" ? "Action" : "Alert"}-limit excursion · {x.areaName}</h1>
          <p>{x.parameterName}: <strong>{x.value} {x.unit}</strong> at {x.takenAt.toISOString().replace("T", " ").slice(0, 16)} UTC</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      {x.disposedAt ? (
        <div className="card">
          <dl className="meta">
            <dt>Impact</dt><dd>{x.impact}</dd>
            <dt>Batches affected</dt><dd>{x.affectedBatches}</dd>
            <dt>Actions</dt><dd>{x.actions}</dd>
            <dt>NCR</dt><dd>{x.ncrRef ?? "—"}</dd>
            <dt>Signed</dt><dd>{x.disposedByName} · {x.disposedAt.toISOString().slice(0, 10)}</dd>
          </dl>
        </div>
      ) : d.mayDispose ? (
        <form action={excursionAction} className="card form">
          <div className="card-head"><h2>Disposition</h2>{x.level === "action" ? <span className="muted small">raise an NCR and give its number</span> : null}</div>
          <input type="hidden" name="excursionId" value={x.excursionId} />
          <label className="field">Impact on product<textarea name="impact" rows={2} required /></label>
          <label className="field">Batches affected (time window), or "none"<input name="affectedBatches" required /></label>
          <label className="field">Actions taken<textarea name="actions" rows={2} required /></label>
          <label className="field">NCR number{x.level === "action" ? " (required)" : ""}<input name="ncrRef" placeholder="RGI-NCR-…" required={x.level === "action"} /></label>
          <label className="field">Password — e-signature “Excursion dispositioned”<input type="password" name="password" autoComplete="current-password" required /></label>
          <button type="submit">Sign disposition</button>
        </form>
      ) : (
        <div className="card"><p className="muted">Waiting for the QA Head's disposition.</p></div>
      )}
    </>
  );
}
