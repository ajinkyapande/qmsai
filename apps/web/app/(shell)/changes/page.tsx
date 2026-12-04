import { listChanges, listMyChangeTasks } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { raiseChangeAction } from "../../change-actions";
import { CHANGE_STATUS, TASK_LABEL } from "./labels";

export const dynamic = "force-dynamic";

/** MGT-REQ-002, 008: change register, the user's change tasks and the "raise a change" form. */
export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => ({
    changes: await listChanges(c),
    tasks: await listMyChangeTasks(c, user.userId),
    mayRaise: await hasPermission(c, user.userId, "mgt.change.raise"),
    types: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM mgt.change_type ORDER BY name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Change control</h1>
          <p>Planned changes, their impact assessment, actions and closure (ISO 13485 4.1.4, 5.4.2).</p>
        </div>
        {data.mayRaise ? <a className="btn" href="#raise">+ Raise a change</a> : null}
      </div>
      <Flash error={error} ok={ok} />

      {data.tasks.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>My change tasks</h2></div>
          <ul className="tasks">
            {data.tasks.map((t, i) => (
              <li key={`${t.changeId}-${t.task}-${i}`}>
                <Link href={`/changes/${t.changeId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main">
                    <span className="docnum">{t.number}</span>
                    <span className="task-title">{t.title}</span>
                    {t.detail ? <span className="muted small">{t.detail}</span> : null}
                  </span>
                  <span className="task-action">{TASK_LABEL[t.task]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head"><h2>Change register</h2><span className="muted small">{data.changes.length} change{data.changes.length === 1 ? "" : "s"}</span></div>
        {data.changes.length === 0 ? (
          <p className="muted">No changes yet.</p>
        ) : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Title</th><th>Type</th><th>Status</th><th>Target date</th><th>Open actions</th></tr></thead>
            <tbody>
              {data.changes.map((ch) => (
                <tr key={ch.changeId}>
                  <td data-label="Number"><Link href={`/changes/${ch.changeId}`}>{ch.number}</Link></td>
                  <td data-label="Title">{ch.title}</td>
                  <td data-label="Type">{ch.typeName}</td>
                  <td data-label="Status"><span className={`badge ${ch.status}`}>{CHANGE_STATUS[ch.status]}</span></td>
                  <td data-label="Target date">{ch.targetDate}</td>
                  <td data-label="Open actions">{ch.openActions}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      {data.mayRaise ? (
        <form action={raiseChangeAction} className="card form" id="raise">
          <div className="card-head"><h2>Raise a change</h2><span className="muted small">saved as a draft</span></div>
          <label className="field">Type
            <select name="typeCode" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {data.types.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
            </select>
          </label>
          <label className="field">Title<input name="title" required /></label>
          <label className="field">Description of the change<textarea name="description" rows={3} required /></label>
          <label className="field">Reason / justification<textarea name="reason" rows={2} required /></label>
          <label className="field">Impacted processes and ISO clauses — one per line<textarea name="impacted" rows={2} /></label>
          <label className="field">Risk assessment<textarea name="riskAssessment" rows={2} required /></label>
          <label className="field">Target implementation date<input type="date" name="targetDate" required /></label>
          <label className="field">Resources needed<input name="resources" /></label>
          <button type="submit">Raise change</button>
        </form>
      ) : null}
    </>
  );
}
