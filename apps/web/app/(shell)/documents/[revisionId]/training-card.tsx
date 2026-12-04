import { getQuestionBank, revisionTrainingRecord, type BankQuestion } from "@qms/peo";
import { hasPermission } from "@qms/kernel";
import { rev2 } from "../../../../components/ui";
import { asUser, type CurrentUser } from "../../../../lib/server";
import { copyQuestionBankAction, setQuestionBankAction } from "../../../actions";

const asLine = (q: BankQuestion) =>
  q.kind === "true_false" ? `TF | ${q.text} | ${q.keyTrue} | ${q.marks}` : `FILL | ${q.text} | ${q.accepted.join("; ")} | ${q.marks}`;

/** Training on this revision (PEO): who must train and their status; question bank for trainers. */
export async function TrainingCard({ user, revisionId, revisionNo, status }: { user: CurrentUser; revisionId: string; revisionNo: number; status: string }) {
  if (!["approved", "effective", "superseded", "obsolete"].includes(status)) return null;
  const data = await asUser(user, async (c) => {
    const tracked = (await c.query(`SELECT 1 FROM peo.revision WHERE revision_id = $1`, [revisionId])).rows.length > 0;
    const author = await hasPermission(c, user.userId, "peo.assessment.author");
    return {
      tracked,
      author,
      record: tracked ? await revisionTrainingRecord(c, revisionId) : [],
      bank: tracked && author ? await getQuestionBank(c, revisionId) : [],
    };
  });
  if (!data.tracked) return null;
  const open = status === "approved" || status === "effective";
  // Mirrors the package rule (PEO-REQ-020): the bank locks at the first scored attempt.
  const locked = data.bank.length > 0 && data.record.some((r) => r.bestPercent !== null);
  return (
    <div className="card" id="training">
      <div className="card-head">
        <h2>Training</h2>
        <span className="muted small">{data.record.filter((r) => r.status === "completed").length}/{data.record.filter((r) => r.status !== "cancelled").length} trained</span>
      </div>
      {data.record.length === 0 ? (
        <p className="muted">No training assigned for this revision.</p>
      ) : (
        <div className="scroll-region"><table className="table">
          <thead><tr><th>Trainee</th><th>Status</th><th>Attempts</th><th>Best</th><th>Verified by</th></tr></thead>
          <tbody>
            {data.record.map((r) => (
              <tr key={r.assignmentId}>
                <td data-label="Trainee">{r.traineeName}</td>
                <td data-label="Status">{r.status === "completed" ? "Trained" : r.status === "open" ? `Open · due ${r.dueDate}` : "Cancelled"}</td>
                <td data-label="Attempts">{r.attempts}</td>
                <td data-label="Best">{r.bestPercent === null ? "—" : `${r.bestPercent}%`}</td>
                <td data-label="Verified by">{r.verifiedBy ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {data.author && open && locked ? (
        <div className="stack">
          <h3>Assessment questions</h3>
          <p className="muted small">Locked: trainees have already attempted this assessment.</p>
          <pre className="bank">{data.bank.map(asLine).join("\n")}</pre>
        </div>
      ) : null}
      {data.author && open && !locked ? (
        <>
          <form action={setQuestionBankAction} className="form">
            <input type="hidden" name="revisionId" value={revisionId} />
            <h3>Assessment questions</h3>
            <p className="muted small">
              One per line: <code>TF | statement | true/false | marks</code> or <code>FILL | sentence with ____ | answer; other answer | marks</code>.
              Trainees never see the answers. Locked after the first attempt.
            </p>
            <textarea name="questions" aria-label="Assessment questions" rows={Math.max(4, data.bank.length + 1)} defaultValue={data.bank.map(asLine).join("\n")} />
            <button type="submit">Save questions</button>
          </form>
          {revisionNo > 0 && data.bank.length === 0 ? (
            <form action={copyQuestionBankAction} className="form">
              <input type="hidden" name="revisionId" value={revisionId} />
              <button type="submit" className="ghost">Copy questions from Rev {rev2(revisionNo - 1)}</button>
            </form>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
