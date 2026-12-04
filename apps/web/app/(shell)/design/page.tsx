import { listProjects } from "@qms/ddv";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { createProjectAction } from "../../design-actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { planning: "Planning", development: "In development", completed: "Completed", cancelled: "Cancelled" };

/** DDV-REQ-002, 012: the register of design projects and the create form. */
export default async function DesignPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    projects: await listProjects(c),
    mayManage: await hasPermission(c, user.userId, "ddv.manage"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Design &amp; development</h1>
          <p>Design projects with plan, inputs, outputs, reviews, verification, validation, transfer and changes (ISO 13485 7.3).</p>
        </div>
        {d.mayManage ? <a className="btn" href="#new">+ New project</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Projects</h2></div>
        {d.projects.length === 0 ? <p className="muted">No design projects yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Project</th><th>Manager</th><th>Inputs verified</th><th>Status</th></tr></thead>
            <tbody>
              {d.projects.map((p) => (
                <tr key={p.projectId}>
                  <td data-label="Project"><Link href={`/design/${p.projectId}`}><span className="docnum">{p.number}</span> {p.name}</Link></td>
                  <td data-label="Manager">{p.managerName}</td>
                  <td data-label="Inputs verified">{p.verifiedInputs} / {p.approvedInputs}</td>
                  <td data-label="Status">{STATUS[p.status]}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayManage ? (
        <form id="new" action={createProjectAction} className="card form">
          <div className="card-head"><h2>New design project</h2></div>
          <label className="field">Product or family<input name="name" required /></label>
          <label className="field">Intended use<input name="intendedUse" required /></label>
          <label className="field">Project manager<select name="managerUserId" defaultValue={user.userId}>{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label className="field">Plan stages (one per line; end a line with * for a design review point)<textarea name="stages" rows={4} required defaultValue={"Concept\nDesign freeze *"} /></label>
          <label className="field">Responsibilities<input name="responsibilities" required /></label>
          <label className="field">Resources<input name="resources" required /></label>
          <label className="field">Risk file reference (optional)<input name="riskFileRef" /></label>
          <button type="submit">Create project</button>
        </form>
      ) : null}
    </>
  );
}
