import { listItems, type ItemKind } from "@qms/val";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { registerItemAction } from "../../validation-actions";
import { FLAG, KIND, USE } from "./labels";

export const dynamic = "force-dynamic";

/** VAL-REQ-002, 006, 008: the validation register and the register form. */
export default async function ValidationPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; kind?: string }> }) {
  const { error, ok, kind } = await searchParams;
  const filter = kind && kind in KIND ? (kind as ItemKind) : undefined;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    items: await listItems(c, filter ? { kind: filter } : {}),
    mayManage: await hasPermission(c, user.userId, "val.manage"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Validation</h1>
          <p>Validated special processes, sterile barrier systems, sterilization and software (ISO 13485 4.1.6, 7.5.6, 7.6).</p>
        </div>
        {d.mayManage ? <a className="btn" href="#register">+ Register</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <p className="chips">
        <Link className="chip" href="/validation">All</Link>
        {Object.entries(KIND).map(([k, v]) => <Link key={k} className="chip" href={`/validation?kind=${k}`}>{v}</Link>)}
      </p>
      <div className="card">
        {d.items.length === 0 ? <p className="muted">Nothing registered{filter ? " of this kind" : ""}.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Item</th><th>Kind</th><th>Revalidation due</th><th>Status</th></tr></thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.itemId}>
                  <td data-label="Number"><Link href={`/validation/${i.itemId}`}>{i.number}</Link></td>
                  <td data-label="Item">{i.name}<div className="muted small">{i.ownerName}{i.softwareVersion ? ` · version ${i.softwareVersion}` : ""}</div></td>
                  <td data-label="Kind">{KIND[i.kind]}</td>
                  <td data-label="Revalidation due">{i.revalidationDue ?? "—"}</td>
                  <td data-label="Status"><span className={`badge ${FLAG[i.flag]?.badge}`}>{FLAG[i.flag]?.label}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayManage ? (
        <form action={registerItemAction} className="card form" id="register">
          <div className="card-head"><h2>Register a process or software</h2></div>
          <div className="form-row">
            <label className="field">Kind<select name="kind" defaultValue="special_process">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Name<input name="name" required /></label>
            <label className="field">Owner<select name="ownerUserId">{d.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="field">Revalidate every (months)<input type="number" min="1" name="intervalMonths" /></label>
          </div>
          <label className="field">Description<textarea name="description" rows={2} required /></label>
          <label className="field">Equipment (numbers, comma separated)<input name="equipment" placeholder="RGI-EQ-001" /></label>
          <label className="field">Critical parameters — one per line: <code>name | range</code><textarea name="parameters" rows={2} placeholder="Seal temperature | 165–175 °C" /></label>
          <fieldset className="field"><legend>Software only</legend>
            <div className="form-row">
              <label className="field">Version<input name="softwareVersion" /></label>
              <label className="field">Supplier<input name="supplier" /></label>
              <label className="field">Used for<select name="intendedUse" defaultValue=""><option value="">—</option>{Object.entries(USE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="field">Risk class<input name="riskClass" placeholder="e.g. high" /></label>
            </div>
          </fieldset>
          <button type="submit">Register</button>
        </form>
      ) : null}
    </>
  );
}
