import { listMyTraining, listVerificationQueue } from "@qms/peo";
import Link from "next/link";
import { Flash, rev2 } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { verifyTrainingAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const { mine, queue } = await asUser(user, async (c) => ({
    mine: await listMyTraining(c, user.userId),
    queue: await listVerificationQueue(c, user.userId),
  }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Training</h1>
          <p>Training on new document revisions (ISO 13485 §6.2)</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />

      <div className="card">
        <div className="card-head">
          <h2>My training</h2>
          <span className="muted small">earliest due first</span>
        </div>
        {mine.length === 0 ? (
          <div className="empty"><div className="big">✓</div>No open training.</div>
        ) : (
          <div className="scroll-region"><table className="table">
            <thead><tr><th>Document</th><th>Due</th><th>Status</th><th>Attempts</th><th></th></tr></thead>
            <tbody>
              {mine.map((t) => (
                <tr key={t.assignmentId}>
                  <td data-label="Document"><span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span></td>
                  <td data-label="Due">{t.dueDate}{t.overdue ? <> <span className="badge obsolete">Overdue</span></> : null}</td>
                  <td data-label="Status">{t.stage === "to_do" ? "To do" : "Passed — waiting for trainer"}</td>
                  <td data-label="Attempts">{t.attempts}</td>
                  <td data-label="">{t.stage === "to_do" ? <Link className="btn" href={`/training/${t.assignmentId}`}>Start</Link> : <Link href={`/training/${t.assignmentId}`}>View</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      {queue.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>Waiting for my verification</h2>
            <span className="muted small">signs “Training verified”</span>
          </div>
          <ul className="tasks">
            {queue.map((q) => (
              <li key={q.assignmentId}>
                <form action={verifyTrainingAction} className="task verify-row">
                  <input type="hidden" name="assignmentId" value={q.assignmentId} />
                  <span className="task-main">
                    <span className="docnum">{q.docNumber} · Rev {rev2(q.revisionNo)}</span>
                    <span className="task-title">{q.traineeName}</span>
                    <span className="muted small">{q.attempts} attempt{q.attempts === 1 ? "" : "s"} · due {q.dueDate}</span>
                  </span>
                  <label className="field">Password — e-signature “Training verified”
                    <input type="password" name="password" autoComplete="current-password" />
                  </label>
                  <button type="submit">Verify</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
