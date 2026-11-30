import { describe, expect, it } from "vitest";
import { acknowledgeTraining } from "../src/assessment";
import { listMyTraining, listVerificationQueue, revisionTrainingRecord } from "../src/lists";
import { setQuestionBank } from "../src/questions";
import { submitAssessment } from "../src/assessment";
import { verifyTraining } from "../src/verify";
import { adminPool, appPool, as, assignmentOf, docEvent, fakeRevision, secret, setupTenant, verifier } from "./helpers";

const admin = adminPool();
const app = appPool();

describe('@req("PEO-REQ-040") training lists', () => {
  it("shows my open training, the trainer's verification queue and the revision's training record", async () => {
    const s = await setupTenant(app, admin);
    const first = fakeRevision({ docNumber: "RGI-SOP-SCM-001" });
    const second = fakeRevision({ docNumber: "RGI-SOP-SCM-002" });
    await docEvent(app, s, "doc.revision.approved", first);
    await docEvent(app, s, "doc.revision.approved", second);
    await admin.query(`UPDATE peo.assignment SET due_date = current_date - 1 WHERE revision_id = $1`, [second.revisionId]);
    await as(app, s, s.trainer, (c) =>
      setQuestionBank(c, { revisionId: second.revisionId, questions: [{ kind: "true_false", text: "Q", keyTrue: true, marks: 2 }] }),
    );

    const aliceFirst = await assignmentOf(admin, first.revisionId, s.alice);
    const aliceSecond = await assignmentOf(admin, second.revisionId, s.alice);
    await as(app, s, s.alice, (c) => acknowledgeTraining(c, verifier, { assignmentId: aliceFirst, credentials: secret }));
    await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: aliceSecond, answers: {}, credentials: secret }));

    const mine = await as(app, s, s.alice, (c) => listMyTraining(c, s.alice));
    expect(mine.map((t) => [t.docNumber, t.overdue, t.stage, t.attempts])).toEqual([
      ["RGI-SOP-SCM-002", true, "to_do", 1],
      ["RGI-SOP-SCM-001", false, "awaiting_verification", 1],
    ]);
    const queue = await as(app, s, s.trainer, (c) => listVerificationQueue(c, s.trainer));
    expect(queue.map((q) => [q.traineeName, q.docNumber])).toEqual([["alice", "RGI-SOP-SCM-001"]]);
    expect(await as(app, s, s.alice, (c) => listVerificationQueue(c, s.alice))).toEqual([]);

    await as(app, s, s.trainer, (c) => verifyTraining(c, verifier, { assignmentId: aliceFirst, credentials: secret }));
    expect(await as(app, s, s.alice, (c) => listMyTraining(c, s.alice))).toHaveLength(1);
    const record = await as(app, s, undefined, (c) => revisionTrainingRecord(c, first.revisionId));
    expect(record.map((r) => [r.traineeName, r.status, r.attempts, r.bestPercent, r.verifiedBy])).toEqual([
      ["alice", "completed", 1, null, "trainer"],
      ["bob", "open", 0, null, null],
      ["trainer", "open", 0, null, null],
      ["trainer2", "open", 0, null, null],
    ]);
    const scored = await as(app, s, undefined, (c) => revisionTrainingRecord(c, second.revisionId));
    expect(scored.find((r) => r.traineeName === "alice")).toMatchObject({ attempts: 1, bestPercent: 0, verifiedBy: null, completedAt: null });
  });
});
