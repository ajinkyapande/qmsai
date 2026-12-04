import { listNotices } from "@qms/cus";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { raiseNoticeAction } from "../../complaint-actions";
import { badge } from "../complaints/labels";
import { NOTICE_KIND, NOTICE_STATUS } from "./labels";

export const dynamic = "force-dynamic";

/** CUS-REQ-010, 014: register of advisory notices / recalls and the raise form (usable at any time). */
export default async function NoticesPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({ notices: await listNotices(c), mayRaise: await hasPermission(c, user.userId, "cus.notice.raise") }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Advisory notices &amp; recall</h1>
          <p>Issue advisory notices and recalls at any time and follow every recipient and authority (ISO 13485 8.3.3, 7.2.3).</p>
        </div>
        {d.mayRaise ? <a className="btn" href="#raise">+ Raise notice</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        {d.notices.length === 0 ? <p className="muted">No notices.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Type</th><th>Products</th><th>Issued</th><th>Acknowledged</th><th>Status</th></tr></thead>
            <tbody>
              {d.notices.map((n) => (
                <tr key={n.noticeId}>
                  <td data-label="Number"><Link href={`/notices/${n.noticeId}`}>{n.number}</Link></td>
                  <td data-label="Type">{NOTICE_KIND[n.kind]}</td>
                  <td data-label="Products">{n.products}</td>
                  <td data-label="Issued">{n.issuedOn ?? "—"}</td>
                  <td data-label="Acknowledged">{n.acknowledged} of {n.recipients}</td>
                  <td data-label="Status"><span className={`badge ${badge(n.status)}`}>{NOTICE_STATUS[n.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayRaise ? (
        <form action={raiseNoticeAction} className="card form" id="raise">
          <div className="card-head"><h2>Raise a notice</h2></div>
          <div className="form-row">
            <label className="field">Type<select name="kind" defaultValue="advisory_notice">{Object.entries(NOTICE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Products<input name="products" required /></label>
            <label className="field">Lots (comma separated)<input name="lots" /></label>
            <label className="field">Related complaint<input name="complaintRef" placeholder="RGI-CMP-…" /></label>
          </div>
          <label className="field">Reason<textarea name="reason" rows={2} required /></label>
          <label className="field">Action required of customers<textarea name="customerAction" rows={2} required /></label>
          <button type="submit">Raise notice</button>
        </form>
      ) : null}
    </>
  );
}
