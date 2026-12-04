import { approvedVendorList, listSuppliers } from "@qms/sup";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { registerSupplierAction } from "../../supplier-actions";
import { APPROVAL_BADGE, APPROVAL_LABEL } from "./labels";

export const dynamic = "force-dynamic";

/** SUP-REQ-002, 007: Approved Vendor List, supplier register and registration form. */
export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    avl: await approvedVendorList(c),
    suppliers: await listSuppliers(c),
    mayManage: await hasPermission(c, user.userId, "sup.supplier.manage"),
    classes: (await c.query<{ code: string; name: string }>(`SELECT code, name FROM sup.supplier_class ORDER BY code`)).rows,
  }));
  const listed = new Set(d.avl.map((r) => r.supplierId));
  const unlisted = d.suppliers.filter((s) => !listed.has(s.supplierId));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Suppliers</h1>
          <p>Approved Vendor List: approval per supplier and scope, quality agreements and evaluations (ISO 13485 4.1.5, 7.4.1). SAP stays the vendor master.</p>
        </div>
        {d.mayManage ? <a className="btn" href="#register">+ Register supplier</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="card-head"><h2>Approved Vendor List</h2><span className="muted small">{d.avl.filter((r) => r.status === "approved").length} approved of {d.avl.length}</span></div>
        {d.avl.length === 0 ? <p className="muted">No supplier has an approval record yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Supplier</th><th>Scope</th><th>Class</th><th>Status</th><th>Agreement</th><th>Last evaluation</th><th>Next evaluation</th></tr></thead>
            <tbody>
              {d.avl.map((r) => (
                <tr key={`${r.supplierId}-${r.scopeKey}`}>
                  <td data-label="Supplier"><Link href={`/suppliers/${r.supplierId}`}>{r.supplierName}</Link>{r.erpCode ? <div className="muted small">SAP {r.erpCode}</div> : null}</td>
                  <td data-label="Scope">{r.scopeName}{r.outsourced ? <div className="muted small">outsourced process</div> : null}</td>
                  <td data-label="Class">{r.classCode ?? "—"}</td>
                  <td data-label="Status"><span className={`badge ${APPROVAL_BADGE[r.status]}`}>{APPROVAL_LABEL[r.status]}</span></td>
                  <td data-label="Agreement">{r.agreement.status === "effective" ? `Effective${r.agreement.reviewDue ? ` · review ${r.agreement.reviewDue}` : ""}` : "—"}</td>
                  <td data-label="Last evaluation">{r.lastEvaluation ? `${r.lastEvaluation.period}: ${r.lastEvaluation.total}% (${r.lastEvaluation.outcome})` : "—"}</td>
                  <td data-label="Next evaluation">{r.nextEvaluationDue ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {unlisted.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>Registered, no approval requested</h2></div>
          <ul className="timeline">{unlisted.map((s) => <li key={s.supplierId}><Link href={`/suppliers/${s.supplierId}`}>{s.name}</Link>{s.erpCode ? ` · SAP ${s.erpCode}` : ""}</li>)}</ul>
        </div>
      ) : null}
      {d.mayManage ? (
        <form action={registerSupplierAction} className="card form" id="register">
          <div className="card-head"><h2>Register a supplier</h2></div>
          <div className="form-row">
            <label className="field">Name<input name="name" required /></label>
            <label className="field">SAP Business Partner code<input name="erpCode" /></label>
            <label className="field">Contact<input name="contact" /></label>
          </div>
          <div className="form-row">
            <label className="field">Class
              <select name="classCode" defaultValue=""><option value="">— later —</option>{d.classes.map((k) => <option key={k.code} value={k.code}>{k.code} · {k.name}</option>)}</select>
            </label>
            <label className="field">Why this class<input name="classRationale" /></label>
          </div>
          <button type="submit">Register</button>
        </form>
      ) : null}
    </>
  );
}
