import { getNc, qualityHistory } from "@qms/qev";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../../components/ui";
import { asUser, currentUser } from "../../../../../lib/server";
import { ncStepAction, raiseCapaAction, reworkVerificationAction } from "../../../../quality-actions";
import { CAPA_STATUS, DISPOSITION, NC_STATUS, STAGE, statusBadge } from "../../labels";

export const dynamic = "force-dynamic";

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** QEV-REQ-003..005: one NCR with evaluation, disposition, rework re-verification, CAPA link and closure. */
export default async function NcPage({ params, searchParams }: { params: Promise<{ ncId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { ncId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => {
    const n = await getNc(c, ncId);
    const sev = (await c.query<{ p: string }>(`SELECT disposition_permission AS p FROM qev.severity WHERE code = $1`, [n.severityCode])).rows[0]?.p ?? "";
    return {
      n,
      history: await qualityHistory(c, ncId),
      mayEvaluate: await hasPermission(c, user.userId, "qev.nc.evaluate"),
      mayDisposition: (await hasPermission(c, user.userId, "qev.nc.disposition")) && (await hasPermission(c, user.userId, sev)),
      mayClose: await hasPermission(c, user.userId, "qev.nc.close"),
      mayRaiseCapa: await hasPermission(c, user.userId, "qev.capa.raise"),
      users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
    };
  });
  const { n } = d;
  const hidden = (action: string) => (<><input type="hidden" name="ncId" value={n.ncId} /><input type="hidden" name="action" value={action} /></>);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/quality">← Nonconformance &amp; CAPA</Link></p>
          <h1><span className="docnum">{n.number}</span> {n.product}</h1>
          <p><span className={`badge ${statusBadge(n.status)}`}>{NC_STATUS[n.status]}</span> · {STAGE[n.stage]} · {n.severityName}{n.capaRequired ? " (CAPA required)" : ""} · raised by {n.raisedByName} on {n.createdAt.toISOString().slice(0, 10)}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Description</dt><dd>{n.description}</dd>
          <dt>Lot / quantity</dt><dd>{n.lotRef ?? "—"} · {n.quantity ?? "—"}{n.lot ? <> · <span className={`badge ${n.lot.onHold ? "rag-red" : n.lot.status === "released" ? "rag-green" : n.lot.status === "rejected" ? "rag-red" : "rag-amber"}`}>lot {n.lot.status}{n.lot.onHold ? ", on hold" : ""}</span></> : n.lotRef ? <span className="muted small"> (not a registered lot)</span> : null}</dd>
          <dt>Department</dt><dd>{n.department ?? "—"}</dd>
          {n.supplierRef ? (<><dt>Supplier</dt><dd>{n.supplierRef}</dd></>) : null}
          {n.investigationNeeded !== null ? (<><dt>Investigation</dt><dd>{n.investigationNeeded ? "Needed" : "Not needed"}{n.investigationNote ? `: ${n.investigationNote}` : ""}</dd></>) : null}
          {n.externalParty ? (<><dt>External party to notify</dt><dd>{n.externalParty}</dd></>) : null}
          {n.customerNotification ? (<><dt>Customer notification</dt><dd>{n.customerNotification}</dd><dt>Field action</dt><dd>{n.fieldAction}</dd></>) : null}
          {n.disposition ? (<><dt>Disposition</dt><dd>{DISPOSITION[n.disposition]}{n.dispositionJustification ? `: ${n.dispositionJustification}` : ""}{n.reworkProcedure ? ` · procedure ${n.reworkProcedure}` : ""}</dd></>) : null}
          {n.reworkVerification ? (<><dt>Rework re-verification</dt><dd>{n.reworkPassed ? "Passed" : "Failed"}: {n.reworkVerification}</dd></>) : null}
          <dt>CAPAs</dt><dd>{n.capas.length === 0 ? "—" : n.capas.map((c) => <span key={c.capaId}><Link href={`/quality/capa/${c.capaId}`}>{c.number}</Link> ({CAPA_STATUS[c.status]}) </span>)}</dd>
        </dl>
      </div>

      {n.status === "open" && d.mayEvaluate ? (
        <form action={ncStepAction} className="card form">
          <div className="card-head"><h2>Evaluate</h2></div>
          {hidden("evaluate")}
          <label className="field">Investigation needed?<select name="investigationNeeded" defaultValue="yes"><option value="yes">Yes</option><option value="no">No</option></select></label>
          <label className="field">Note (justify if no investigation)<input name="investigationNote" /></label>
          <label className="field">External party to notify (e.g. supplier), if any<input name="externalParty" /></label>
          {n.stage === "post_delivery" ? (
            <>
              <label className="field">Customer notification assessment<input name="customerNotification" required /></label>
              <label className="field">Field action assessment<input name="fieldAction" required /></label>
            </>
          ) : null}
          <Pw meaning="Nonconformance evaluated" />
          <button type="submit">Sign evaluation</button>
        </form>
      ) : null}

      {n.status === "evaluated" && d.mayDisposition ? (
        <form action={ncStepAction} className="card form">
          <div className="card-head"><h2>Disposition</h2></div>
          {hidden("disposition")}
          <label className="field">Decision<select name="disposition" defaultValue="reject">{Object.entries(DISPOSITION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="field">Justification (required for a concession)<input name="justification" /></label>
          <label className="field">Concession: regulatory requirements are met?<select name="regulatoryConfirmed" defaultValue="no"><option value="no">No / not applicable</option><option value="yes">Yes, confirmed</option></select></label>
          <label className="field">Rework: approved procedure (document number)<input name="reworkProcedure" /></label>
          <Pw meaning="Disposition approved" />
          <button type="submit">Sign disposition</button>
        </form>
      ) : null}

      {n.status === "dispositioned" && n.disposition === "rework" && d.mayEvaluate ? (
        <form action={reworkVerificationAction} className="card form">
          <div className="card-head"><h2>Rework re-verification</h2><span className="muted small">against the original acceptance criteria</span></div>
          <input type="hidden" name="ncId" value={n.ncId} />
          <label className="field">Result<input name="result" required /></label>
          <label className="field">Passed?<select name="passed" defaultValue="yes"><option value="yes">Passed</option><option value="no">Failed</option></select></label>
          <button type="submit">Record re-verification</button>
        </form>
      ) : null}

      {n.status !== "closed" && n.status !== "cancelled" && d.mayRaiseCapa ? (
        <details className="card">
          <summary><strong>Raise a CAPA from this NCR</strong>{n.capaRequired && n.capas.length === 0 ? <span className="badge rag-amber">required before closure</span> : null}</summary>
          <form action={raiseCapaAction} className="form">
            <input type="hidden" name="ncId" value={n.ncId} />
            <input type="hidden" name="severityCode" value={n.severityCode} />
            <div className="form-row">
              <label className="field">Kind<select name="kind" defaultValue="corrective"><option value="corrective">Corrective</option><option value="preventive">Preventive</option></select></label>
              <label className="field">Owner<select name="ownerUserId">{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="field">Department<input name="department" defaultValue={n.department ?? ""} /></label>
            </div>
            <label className="field">Problem statement<textarea name="problem" rows={2} required defaultValue={n.description} /></label>
            <button type="submit">Raise CAPA</button>
          </form>
        </details>
      ) : null}

      {n.status === "dispositioned" && d.mayClose ? (
        <form action={ncStepAction} className="card form">
          <div className="card-head"><h2>Close</h2></div>
          {hidden("close")}
          <Pw meaning="Nonconformance closed" />
          <button type="submit">Close NCR</button>
        </form>
      ) : null}

      {(n.status === "open" || n.status === "evaluated") && d.mayEvaluate ? (
        <details className="card">
          <summary className="small">Cancel this NCR</summary>
          <form action={ncStepAction} className="form">
            {hidden("cancel")}
            <label className="field">Reason<input name="reason" required /></label>
            <button type="submit" className="ghost">Cancel NCR</button>
          </form>
        </details>
      ) : null}

      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">{d.history.map((h, i) => <li key={i}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}{h.reason ? ` · ${h.reason}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>)}</ul>
      </details>
    </>
  );
}
