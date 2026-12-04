import { listReviews } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import Link from "next/link";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { planReviewAction } from "../../review-actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { planned: "Planned", held: "Held", closed: "Closed", cancelled: "Cancelled" };

/** MGT-REQ-031, 035: management review register and planning form. */
export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    reviews: await listReviews(c),
    mayPrepare: await hasPermission(c, user.userId, "mgt.review.prepare"),
    chairs: (await c.query<{ id: string; name: string }>(
      `SELECT DISTINCT u.id, u.display_name AS name FROM kernel.app_user u JOIN kernel.user_role ur ON ur.user_id = u.id
         JOIN kernel.role_permission rp ON rp.role_key = ur.role_key AND rp.permission = 'mgt.review.approve' WHERE u.status = 'active' ORDER BY name`,
    )).rows,
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Management review</h1>
          <p>Planned reviews of the QMS with the ISO 13485 5.6.2 inputs and 5.6.3 outputs.</p>
        </div>
        {d.mayPrepare ? <a className="btn" href="#plan">+ Plan review</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        {d.reviews.length === 0 ? <p className="muted">No reviews yet.</p> : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Number</th><th>Review</th><th>Date</th><th>Status</th><th>Open actions</th></tr></thead>
            <tbody>
              {d.reviews.map((r) => (
                <tr key={r.reviewId}>
                  <td data-label="Number"><Link href={`/reviews/${r.reviewId}`}>{r.number}</Link></td>
                  <td data-label="Review">{r.title}</td>
                  <td data-label="Date">{r.plannedDate}</td>
                  <td data-label="Status"><span className={`badge ${r.status === "closed" ? "rag-green" : r.status === "cancelled" ? "draft" : "rag-amber"}`}>{STATUS[r.status]}</span></td>
                  <td data-label="Open actions">{r.openActions}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {d.mayPrepare ? (
        <form action={planReviewAction} className="card form" id="plan">
          <div className="card-head"><h2>Plan a review</h2></div>
          <div className="form-row">
            <label className="field">Title<input name="title" required /></label>
            <label className="field">Meeting date<input type="date" name="plannedDate" required /></label>
            <label className="field">Period from<input type="date" name="periodFrom" required /></label>
            <label className="field">Period to<input type="date" name="periodTo" required /></label>
          </div>
          <label className="field">Chair (top management)<select name="chairUserId">{d.chairs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <fieldset className="field"><legend>Attendees</legend>
            <div className="chips">{d.users.map((u) => <label key={u.id} className="chip"><input type="checkbox" name="attendeeIds" value={u.id} /> {u.name}</label>)}</div>
          </fieldset>
          <button type="submit">Plan review</button>
        </form>
      ) : null}
    </>
  );
}
