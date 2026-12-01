import { getAssessment } from "@qms/peo";
import Link from "next/link";
import { Flash, rev2 } from "../../../../components/ui";
import { asUser, currentUser } from "../../../../lib/server";
import { submitAssessmentAction } from "../../../actions";

export const dynamic = "force-dynamic";

export default async function AssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { assignmentId } = await params;
  const { error, ok } = await searchParams;
  const user = await currentUser();
  const view = await asUser(user, (c) => getAssessment(c, assignmentId));
  const passed = view.attempts.some((a) => a.passed);
  const canAttempt = view.status === "open" && !passed && (view.attemptsLeft === null || view.attemptsLeft > 0);
  const total = view.questions.reduce((n, q) => n + q.marks, 0);
  return (
    <>
      <p><Link href="/training">← Training</Link></p>
      <Flash error={error} ok={ok} />
      <div className="card">
        <div className="docnum">{view.docNumber} · Rev {rev2(view.revisionNo)}</div>
        <h1>{view.mode === "assessment" ? "Training assessment" : "Read and understood"}</h1>
        <div className="chips">
          <span className="chip">Due {view.dueDate}</span>
          {view.mode === "assessment" ? <span className="chip">{view.questions.length} questions · {total} marks</span> : null}
          {view.passMarkPercent !== null && view.mode === "assessment" ? <span className="chip">Pass mark {view.passMarkPercent}%</span> : null}
          <span className="chip">{view.attemptsLeft === null ? "Unlimited attempts" : `${view.attemptsLeft} attempt${view.attemptsLeft === 1 ? "" : "s"} left`}</span>
        </div>
        <p className="muted small"><Link href={`/documents/${view.revisionId}`}>Read the document</Link> before you start.</p>
      </div>

      {canAttempt ? (
        <form action={submitAssessmentAction} className="card form">
          <input type="hidden" name="assignmentId" value={view.assignmentId} />
          <input type="hidden" name="mode" value={view.mode} />
          {view.mode === "assessment" ? (
            view.questions.map((q) => (
              <fieldset key={q.id} className="question">
                <legend><span className="section-num">{q.position}</span> {q.text} <span className="muted small">({q.marks} marks)</span></legend>
                {q.kind === "true_false" ? (
                  <div className="chips">
                    <label className="check"><input type="radio" name={`q_${q.id}`} value="true" /> True</label>
                    <label className="check"><input type="radio" name={`q_${q.id}`} value="false" /> False</label>
                  </div>
                ) : (
                  <input name={`q_${q.id}`} placeholder="Your answer" />
                )}
              </fieldset>
            ))
          ) : (
            <p>This revision has no assessment. Confirm that you have read and understood it.</p>
          )}
          <label className="field">Password — e-signature “{view.mode === "assessment" ? "Trained — assessment submitted" : "Read and understood"}”
            <input type="password" name="password" autoComplete="current-password" />
          </label>
          <button type="submit">{view.mode === "assessment" ? "Submit answers" : "I have read and understood"}</button>
        </form>
      ) : null}

      {view.attempts.length > 0 ? (
        <div className="card">
          <div className="card-head"><h2>Attempts</h2></div>
          <ul className="timeline">
            {view.attempts.map((a) => (
              <li key={a.attemptNo}>
                <strong>Attempt {a.attemptNo}</strong> · {a.score === null ? "Read and understood" : `${a.score}/${a.maxScore} (${a.percent}%)`} · {a.passed ? "passed" : "not passed"}
                <div className="when">{a.createdAt.toISOString().replace("T", " ").slice(0, 16)} UTC</div>
              </li>
            ))}
          </ul>
          {passed && view.status === "open" ? <p className="muted">Passed — a trainer verifies it next.</p> : null}
          {view.status === "completed" ? <p>Training complete and verified.</p> : null}
        </div>
      ) : null}
    </>
  );
}
