import { managementRepresentatives, organisation, organisationVersions, type PositionView } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { appointMrAction, approveOrganisationAction, definePositionAction, defineProcessAction, setRaciAction } from "../../organisation-actions";

export const dynamic = "force-dynamic";

function Tree({ positions, parent }: { positions: PositionView[]; parent: string | null }) {
  const children = positions.filter((p) => p.reportsTo === parent);
  if (children.length === 0) return null;
  return (
    <ul className="org-tree">
      {children.map((p) => (
        <li key={p.key}>
          <strong>{p.title}</strong>{p.department ? <span className="muted small"> · {p.department}</span> : null}
          <div className="small">
            {p.holders.length === 0 ? <span className="muted">vacant</span> : p.holders.map((h) => (
              <span key={h.userId} className="chip">{h.name}{h.missingRoles.length > 0 ? ` ⚠ lacks ${h.missingRoles.join(", ")}` : ""}</span>
            ))}
          </div>
          <Tree positions={positions} parent={p.key} />
        </li>
      ))}
    </ul>
  );
}

/** MGT-REQ-020..023: org chart, RACI matrix, approved versions and the Management Representative. */
export default async function OrganisationPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    org: await organisation(c),
    versions: await organisationVersions(c),
    mrs: await managementRepresentatives(c),
    mayManage: await hasPermission(c, user.userId, "mgt.org.manage"),
    mayApprove: await hasPermission(c, user.userId, "mgt.org.approve"),
    mayAppoint: await hasPermission(c, user.userId, "mgt.policy.approve"),
    roles: (await c.query<{ key: string; name: string }>(`SELECT key, name FROM kernel.role ORDER BY name`)).rows,
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const mr = d.mrs.find((m) => m.current);
  const latest = d.versions[0];
  const flagged = d.org.positions.flatMap((p) => p.holders.filter((h) => h.missingRoles.length > 0)).length;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Organisation &amp; responsibilities</h1>
          <p>
            {mr ? `Management Representative: ${mr.name} (since ${mr.startDate})` : "No Management Representative appointed."} ·{" "}
            {latest ? `approved version ${latest.version} (${latest.reason}, ${latest.approvedByName}, ${latest.approvedAt.toISOString().slice(0, 10)})` : "not approved yet"}
          </p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Org chart</h2>{flagged > 0 ? <span className="badge rag-amber">{flagged} holder(s) lack a role their position needs</span> : null}</div>
        {d.org.positions.length === 0 ? <p className="muted">No positions yet.</p> : <Tree positions={d.org.positions} parent={null} />}
      </div>
      <div className="card">
        <div className="card-head"><h2>RACI matrix</h2><span className="muted small">R responsible · A accountable · C consulted · I informed</span></div>
        {d.org.processes.length === 0 ? <p className="muted">No processes yet.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="table raci">
              <thead><tr><th>Process</th>{d.org.positions.map((p) => <th key={p.key}>{p.title}</th>)}</tr></thead>
              <tbody>
                {d.org.processes.map((pr) => (
                  <tr key={pr.key}>
                    <td data-label="Process">{pr.name}</td>
                    {d.org.positions.map((p) => <td key={p.key} data-label={p.title}>{d.org.raci[pr.key]?.[p.key] ?? ""}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {d.mayApprove ? (
        <form action={approveOrganisationAction} className="card form">
          <div className="card-head"><h2>Approve the organisation</h2><span className="muted small">signed snapshot of the org chart and RACI</span></div>
          <label className="field">Reason (e.g. annual review, organisation change)<input name="reason" required /></label>
          <label className="field">Password — e-signature “Organisation and responsibilities approved”<input type="password" name="password" autoComplete="current-password" required /></label>
          <button type="submit">Approve</button>
        </form>
      ) : null}
      {d.mayAppoint ? (
        <form action={appointMrAction} className="card form">
          <div className="card-head"><h2>Appoint the Management Representative</h2></div>
          <div className="form-row">
            <label className="field">Person<select name="userId">{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="field">From<input type="date" name="startDate" required /></label>
          </div>
          <label className="field">Password — e-signature “Management Representative appointed”<input type="password" name="password" autoComplete="current-password" required /></label>
          <button type="submit">Appoint</button>
        </form>
      ) : null}
      {d.mayManage ? (
        <>
          <form action={definePositionAction} className="card form">
            <div className="card-head"><h2>Add or change a position</h2><span className="muted small">same key = change</span></div>
            <div className="form-row">
              <label className="field">Key (e.g. qa_head)<input name="key" required /></label>
              <label className="field">Title<input name="title" required /></label>
              <label className="field">Department<input name="department" /></label>
              <label className="field">Reports to
                <select name="reportsTo" defaultValue=""><option value="">— top —</option>{d.org.positions.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}</select>
              </label>
            </div>
            <fieldset className="field"><legend>Holders</legend>
              <div className="chips">{d.users.map((u) => <label key={u.id} className="chip"><input type="checkbox" name="holderIds" value={u.id} /> {u.name}</label>)}</div>
            </fieldset>
            <fieldset className="field"><legend>System roles this position needs</legend>
              <div className="chips">{d.roles.map((r) => <label key={r.key} className="chip"><input type="checkbox" name="roleKeys" value={r.key} /> {r.name}</label>)}</div>
            </fieldset>
            <button type="submit">Save position</button>
          </form>
          <form action={defineProcessAction} className="card form">
            <div className="card-head"><h2>Add a process</h2></div>
            <div className="form-row">
              <label className="field">Key (e.g. change_control)<input name="key" required /></label>
              <label className="field">Name<input name="name" required /></label>
            </div>
            <button type="submit">Save process</button>
          </form>
          {d.org.processes.length > 0 && d.org.positions.length > 0 ? (
            <form action={setRaciAction} className="card form">
              <div className="card-head"><h2>Set RACI for a process</h2><span className="muted small">replaces the process’s letters</span></div>
              <label className="field">Process<select name="processKey">{d.org.processes.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
              <div className="form-row">
                {d.org.positions.map((p) => (
                  <label key={p.key} className="field">{p.title}
                    <select name={`letter_${p.key}`} defaultValue=""><option value="">—</option>{["R", "A", "C", "I"].map((l) => <option key={l} value={l}>{l}</option>)}</select>
                  </label>
                ))}
              </div>
              <button type="submit">Save RACI</button>
            </form>
          ) : null}
        </>
      ) : null}
      {d.mrs.length + d.versions.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>History</h2></div>
          <ul className="timeline">
            {d.versions.map((v) => <li key={`v${v.version}`}>Organisation version {v.version} approved: {v.reason}<div className="when">{v.approvedByName} · {v.approvedAt.toISOString().slice(0, 10)}</div></li>)}
            {d.mrs.map((m) => <li key={m.appointmentId}>Management Representative: {m.name} from {m.startDate}<div className="when">appointed by {m.appointedByName} · {m.appointedAt.toISOString().slice(0, 10)}</div></li>)}
          </ul>
        </div>
      ) : null}
    </>
  );
}
