import { getItem, itemHistory, REQUIRED_STAGES } from "@qms/val";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { itemStepAction, stageAction } from "../../../validation-actions";
import { KIND, STAGE, USE } from "../labels";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { not_validated: "Not validated", validated: "Validated", revalidation_required: "Revalidation required", retired: "Retired" };

function Pw({ meaning }: { meaning: string }) {
  return <label className="field">Password — e-signature “{meaning}”<input type="password" name="password" autoComplete="current-password" required /></label>;
}

/** VAL-REQ-003..008: one validated item with its stages, approval, revalidation and history. */
export default async function ValidationItemPage({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { itemId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    i: await getItem(c, itemId),
    history: await itemHistory(c, itemId),
    mayManage: await hasPermission(c, user.userId, "val.manage"),
    mayExecute: await hasPermission(c, user.userId, "val.execute"),
    mayApprove: await hasPermission(c, user.userId, "val.approve"),
  }));
  const { i } = d;
  const hidden = (action?: string) => (<><input type="hidden" name="itemId" value={i.itemId} />{action ? <input type="hidden" name="action" value={action} /> : null}</>);
  const open = i.status === "not_validated" || i.status === "revalidation_required";
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small"><Link href="/validation">← Validation</Link></p>
          <h1><span className="docnum">{i.number}</span> {i.name}</h1>
          <p><span className={`badge ${i.status === "validated" ? "rag-green" : i.status === "retired" || i.status === "not_validated" ? "draft" : "rag-red"}`}>{STATUS[i.status]}</span> · {KIND[i.kind]} · owner {i.ownerName} · cycle {i.cycle}{i.revalidationDue ? ` · revalidation due ${i.revalidationDue}` : ""}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <dl className="meta">
          <dt>Description</dt><dd>{i.description}</dd>
          <dt>Equipment</dt><dd>{i.equipment.join(", ") || "—"}</dd>
          <dt>Critical parameters</dt><dd>{i.parameters.length === 0 ? "—" : i.parameters.map((p) => `${p.name}: ${p.range}`).join(" · ")}</dd>
          {i.kind === "software" ? (<><dt>Version / supplier</dt><dd>{i.softwareVersion} · {i.supplier ?? "—"}</dd><dt>Used for / risk</dt><dd>{i.intendedUse ? USE[i.intendedUse] : "—"} · {i.riskClass}</dd></>) : null}
          <dt>Revalidation</dt><dd>{i.intervalMonths ? `every ${i.intervalMonths} months` : "on change only"}</dd>
          <dt>Required stages</dt><dd>{(REQUIRED_STAGES[i.kind] as readonly string[]).map((s) => STAGE[s]).join(", ")}{open && i.missingStages.length > 0 ? <span className="muted small"> · still missing in this cycle: {i.missingStages.map((s) => STAGE[s]).join(", ")}</span> : null}</dd>
        </dl>
      </div>

      <div className="card">
        <div className="card-head"><h2>Validation records</h2></div>
        {i.stages.length === 0 ? <p className="muted">No stage recorded yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Cycle</th><th>Stage</th><th>Protocol / report</th><th>Date</th><th>Result</th><th>By</th></tr></thead>
            <tbody>
              {i.stages.map((s) => (
                <tr key={s.stageId}>
                  <td data-label="Cycle">{s.cycle}</td>
                  <td data-label="Stage">{STAGE[s.stage]}<div className="muted small">{s.summary}</div></td>
                  <td data-label="Protocol">{s.protocolRef} / {s.reportRef}</td>
                  <td data-label="Date">{s.performedOn}</td>
                  <td data-label="Result"><span className={`badge ${s.passed ? "rag-green" : "rag-red"}`}>{s.passed ? "Pass" : "Fail"}</span></td>
                  <td data-label="By">{s.recordedByName}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {open && d.mayExecute ? (
          <details open={i.stages.length === 0}>
            <summary className="small">Record a stage</summary>
            <form action={stageAction} className="form">
              {hidden()}
              <div className="form-row">
                <label className="field">Stage<select name="stage" defaultValue={i.missingStages[0]}>{(REQUIRED_STAGES[i.kind] as readonly string[]).map((s) => <option key={s} value={s}>{STAGE[s]}</option>)}</select></label>
                <label className="field">Protocol reference<input name="protocolRef" required /></label>
                <label className="field">Report reference<input name="reportRef" required /></label>
                <label className="field">Date<input type="date" name="performedOn" required defaultValue={today} /></label>
              </div>
              <label className="field">Result<select name="passed" defaultValue="yes"><option value="yes">Pass</option><option value="no">Fail</option></select></label>
              <label className="field">Summary<textarea name="summary" rows={2} required /></label>
              <Pw meaning="Validation stage recorded" />
              <button type="submit">Sign stage record</button>
            </form>
          </details>
        ) : null}
      </div>

      {open && d.mayApprove ? (
        <form action={itemStepAction} className="card form">
          {hidden("approve")}
          <div className="card-head"><h2>QA approval</h2>{i.missingStages.length > 0 ? <span className="muted small">needs every required stage passed</span> : null}</div>
          <Pw meaning="Validation approved" />
          <button type="submit">Approve validation</button>
        </form>
      ) : null}

      {i.status !== "retired" && (d.mayExecute || d.mayManage) ? (
        <div className="card">
          <div className="card-head"><h2>Changes</h2></div>
          {i.status === "validated" && d.mayExecute ? (
            <form action={itemStepAction} className="form">{hidden("revalidate")}<label className="field">Reason for revalidation (process, parameter or equipment change)<input name="reason" required /></label><button type="submit" className="ghost">Start revalidation</button></form>
          ) : null}
          {i.kind === "software" && d.mayExecute ? (
            <form action={itemStepAction} className="form">{hidden("version")}<div className="form-row"><label className="field">New version<input name="version" required /></label><label className="field">Reason<input name="reason" required /></label></div><button type="submit" className="ghost">Record new version{i.status === "validated" ? " (starts revalidation)" : ""}</button></form>
          ) : null}
          {d.mayManage ? (
            <details><summary className="small">Retire</summary><form action={itemStepAction} className="form">{hidden("retire")}<label className="field">Reason<input name="reason" required /></label><button type="submit" className="ghost">Retire</button></form></details>
          ) : null}
        </div>
      ) : null}

      <details className="card">
        <summary><strong>History</strong> <span className="muted small">{d.history.length} events</span></summary>
        <ul className="timeline">{d.history.map((h, k) => <li key={k}>{h.action}{h.actorName ? ` · ${h.actorName}` : ""}{h.reason ? ` · ${h.reason}` : ""}<div className="when">{h.at.toISOString().replace("T", " ").slice(0, 16)} UTC</div></li>)}</ul>
      </details>
    </>
  );
}
