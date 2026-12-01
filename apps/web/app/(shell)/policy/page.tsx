import { policyAcknowledgements, qualityPolicyVersions } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { acknowledgePolicyAction, publishPolicyAction } from "../../policy-actions";

export const dynamic = "force-dynamic";

/** MGT-REQ-010, 011: the quality policy, its versions and who has confirmed the current one. */
export default async function PolicyPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const data = await asUser(user, async (c) => {
    const mayPublish = await hasPermission(c, user.userId, "mgt.policy.approve");
    const mayFollow = mayPublish || (await hasPermission(c, user.userId, "mgt.objective.manage"));
    const acks = await policyAcknowledgements(c);
    return { versions: await qualityPolicyVersions(c), acks, mayPublish, mayFollow, confirmed: acks?.confirmed.some((a) => a.userId === user.userId) ?? false };
  });
  const current = data.versions[0];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Quality policy</h1>
          <p>{current ? `Version ${current.version} · approved by ${current.publishedByName} on ${current.publishedAt.toISOString().slice(0, 10)}${current.reviewDueDate ? ` · review due ${current.reviewDueDate}` : ""}` : "No quality policy has been published yet — its wording is for top management."}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      {current ? (
        <div className="card">
          <p style={{ whiteSpace: "pre-wrap", fontSize: "1.05rem" }}>{current.statement}</p>
          {data.confirmed ? (
            <p className="muted small">✓ You have confirmed that you read and understood this version.</p>
          ) : (
            <form action={acknowledgePolicyAction} className="form">
              <input type="hidden" name="version" value={current.version} />
              <div className="alert warn">Please confirm that you have read and understood the quality policy.</div>
              <button type="submit">I have read and understood the quality policy</button>
            </form>
          )}
        </div>
      ) : null}
      {data.mayFollow && data.acks ? (
        <div className="card">
          <div className="card-head"><h2>Confirmations</h2><span className="muted small">version {data.acks.version}: {data.acks.confirmed.length} confirmed · {data.acks.pending.length} pending</span></div>
          <p className="small"><strong>Pending:</strong> {data.acks.pending.map((p) => p.name).join(", ") || "nobody"}</p>
          <p className="small"><strong>Confirmed:</strong> {data.acks.confirmed.map((p) => `${p.name} (${p.at.toISOString().slice(0, 10)})`).join(", ") || "nobody yet"}</p>
        </div>
      ) : null}
      {data.versions.length > 1 ? (
        <div className="card">
          <div className="card-head"><h2>Earlier versions</h2></div>
          <ul className="timeline">
            {data.versions.slice(1).map((v) => (
              <li key={v.version}>
                Version {v.version}: {v.statement}
                <div className="when">approved by {v.publishedByName} on {v.publishedAt.toISOString().slice(0, 10)}</div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {data.mayPublish ? (
        <form action={publishPolicyAction} className="card form">
          <div className="card-head"><h2>Publish a new version</h2><span className="muted small">signed · everyone is asked to confirm it</span></div>
          <label className="field">Policy statement<textarea name="statement" rows={5} defaultValue={current?.statement ?? ""} required /></label>
          <label className="field">Review due (optional)<input type="date" name="reviewDueDate" /></label>
          <label className="field">Password — e-signature “Quality policy approved”<input type="password" name="password" autoComplete="current-password" required /></label>
          <button type="submit">Publish policy</button>
        </form>
      ) : null}
    </>
  );
}
