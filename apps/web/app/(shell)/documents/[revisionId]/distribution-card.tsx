import { acknowledgementRecord, getDistribution } from "@qms/doc";
import { hasPermission } from "@qms/kernel";
import { asUser, type CurrentUser } from "../../../../lib/server";
import { acknowledgeAction, setDistributionAction } from "../../../actions";

/** Distribution list (DOC-REQ-051) and read-and-understood status (DOC-REQ-052) of a document revision. */
export async function DistributionCard({ user, rev }: { user: CurrentUser; rev: { revisionId: string; documentId: string; status: string } }) {
  const data = await asUser(user, async (c) => ({
    list: await getDistribution(c, rev.documentId),
    record: await acknowledgementRecord(c, rev.revisionId),
    mine: (await c.query(`SELECT 1 FROM doc.acknowledgement WHERE revision_id = $1 AND user_id = $2 AND status = 'pending'`, [rev.revisionId, user.userId])).rowCount === 1,
    canEdit: (await hasPermission(c, user.userId, "doc.admin")) || (await hasPermission(c, user.userId, "doc.revision.author")),
    roles: (await c.query<{ key: string; name: string }>(`SELECT key, name FROM kernel.role ORDER BY name`)).rows,
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const roleName = Object.fromEntries(data.roles.map((r) => [r.key, r.name]));
  const userName = Object.fromEntries(data.users.map((u) => [u.id, u.name]));
  const confirmed = data.record.filter((r) => r.status === "acknowledged").length;
  return (
    <div className="card" id="distribution">
      <div className="card-head">
        <h2>Distribution</h2>
        <span className="muted small">notified when a revision becomes effective</span>
      </div>
      {data.mine ? (
        <form action={acknowledgeAction} className="form" style={{ marginBottom: 12 }}>
          <input type="hidden" name="revisionId" value={rev.revisionId} />
          <div className="alert warn">You are asked to confirm that you have read and understood this revision.</div>
          <button type="submit">I have read and understood</button>
        </form>
      ) : null}
      <p className="small">
        {data.list.roleKeys.length + data.list.userIds.length === 0
          ? "No distribution list yet."
          : [...data.list.roleKeys.map((k) => roleName[k] ?? k), ...data.list.userIds.map((id) => userName[id] ?? "former user")].join(" · ")}
      </p>
      {data.record.length > 0 ? (
        <>
          <p className="muted small">Read and understood: {confirmed} of {data.record.filter((r) => r.status !== "cancelled").length}</p>
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Person</th><th>Status</th><th>Confirmed</th></tr></thead>
            <tbody>
              {data.record.map((r) => (
                <tr key={r.userName}>
                  <td data-label="Person">{r.userName}</td>
                  <td data-label="Status">{r.status === "acknowledged" ? "Read and understood" : r.status === "pending" ? "Waiting" : "Cancelled"}</td>
                  <td data-label="Confirmed">{r.acknowledgedAt ? `${r.acknowledgedAt.toISOString().replace("T", " ").slice(0, 16)} UTC` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      ) : null}
      {data.canEdit && !["superseded", "obsolete", "withdrawn"].includes(rev.status) ? (
        <details>
          <summary>Change the distribution list</summary>
          <form action={setDistributionAction} className="form">
            <input type="hidden" name="documentId" value={rev.documentId} />
            <input type="hidden" name="revisionId" value={rev.revisionId} />
            <fieldset className="roles">
              <legend>Roles</legend>
              {data.roles.map((r) => (
                <label key={r.key} className="check"><input type="checkbox" name="roleKeys" value={r.key} defaultChecked={data.list.roleKeys.includes(r.key)} /> {r.name}</label>
              ))}
            </fieldset>
            <fieldset className="roles">
              <legend>Named people</legend>
              {data.users.map((u) => (
                <label key={u.id} className="check"><input type="checkbox" name="userIds" value={u.id} defaultChecked={data.list.userIds.includes(u.id)} /> {u.name}</label>
              ))}
            </fieldset>
            <button type="submit" className="ghost">Save distribution list</button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
