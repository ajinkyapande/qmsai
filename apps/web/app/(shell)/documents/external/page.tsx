import { listExternalDocuments } from "@qms/doc";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { recordExternalCheckAction, registerExternalAction, withdrawExternalAction } from "../../../actions";

export const dynamic = "force-dynamic";

/** DOC-REQ-070: standards and regulations of external origin, with periodic checks for newer editions. */
export default async function ExternalDocumentsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => ({
    list: await listExternalDocuments(c),
    isAdmin: await hasPermission(c, user.userId, "doc.admin"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
    today: (await c.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]?.d ?? "",
  }));
  return (
    <>
      <p><Link href="/documents">← Documents</Link></p>
      <div className="page-head">
        <div>
          <h1>External documents</h1>
          <p>Standards and regulations the QMS relies on (ISO 13485 §4.2.4 f) · {data.list.filter((e) => e.status === "active").length} active</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        {data.list.length === 0 ? (
          <p className="muted">Nothing registered yet.</p>
        ) : (
          <ul className="tasks">
            {data.list.map((e) => (
              <li key={e.id} className="task user-row">
                <span className="task-main">
                  <span className="docnum">{e.identifier} · {e.edition}</span>
                  <span className="task-title">{e.title}</span>
                  <span className="muted small">
                    {e.source} · owner {e.ownerName}{e.distribution ? ` · used by ${e.distribution}` : ""} · checked {e.lastChecked} · next check{" "}
                    {e.nextCheckDue}
                  </span>
                  {e.status === "withdrawn" ? <span className="badge obsolete">Withdrawn</span> : e.overdue ? <span className="badge obsolete">Check overdue</span> : null}
                </span>
                {e.status === "active" ? (
                  <details>
                    <summary>Record a check</summary>
                    <form action={recordExternalCheckAction} className="form">
                      <input type="hidden" name="externalId" value={e.id} />
                      <div className="form-row">
                        <label className="field">Checked on<input type="date" name="checkedOn" defaultValue={data.today} /></label>
                        <label className="field">Outcome
                          <select name="outcome"><option value="current">Still the current edition</option><option value="newer_edition">Newer edition found</option></select>
                        </label>
                        <label className="field">New edition<input name="newEdition" placeholder="e.g. 2025" /></label>
                      </div>
                      <label className="field">Note<input name="note" /></label>
                      <button type="submit" className="ghost">Record check</button>
                    </form>
                    {data.isAdmin ? (
                      <form action={withdrawExternalAction} className="form-row">
                        <input type="hidden" name="externalId" value={e.id} />
                        <label className="field">Reason<input name="reason" required /></label>
                        <button type="submit" className="danger">Withdraw</button>
                      </form>
                    ) : null}
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      {data.isAdmin ? (
        <form action={registerExternalAction} className="card form">
          <div className="card-head"><h2>Register an external document</h2><span className="muted small">document controller · audited</span></div>
          <div className="form-row">
            <label className="field">Identifier<input name="identifier" required placeholder="ISO 11607-1" /></label>
            <label className="field">Edition<input name="edition" required placeholder="2019" /></label>
            <label className="field">Source<input name="source" required placeholder="ISO" /></label>
          </div>
          <label className="field">Title<input name="title" required /></label>
          <div className="form-row">
            <label className="field">Owner
              <select name="ownerUserId">{data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            </label>
            <label className="field">Check every (months)<input type="number" name="checkIntervalMonths" min={1} defaultValue={12} /></label>
            <label className="field">Last checked<input type="date" name="lastChecked" defaultValue={data.today} /></label>
          </div>
          <label className="field">Used by (distribution)<input name="distribution" placeholder="QA, Production" /></label>
          <button type="submit">Register</button>
        </form>
      ) : null}
    </>
  );
}
