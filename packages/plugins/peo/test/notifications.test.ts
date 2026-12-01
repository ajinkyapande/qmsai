import { describe, expect, it } from "vitest";
import { acknowledgeTraining, submitAssessment } from "../src/assessment";
import { setQuestionBank } from "../src/questions";
import { verifyTraining } from "../src/verify";
import { adminPool, appPool, as, assignmentOf, docEvent, fakeRevision, secret, setupTenant, verifier, type PeoSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

const notes = async (s: PeoSetup) =>
  (
    await admin.query<{ user_id: string; kind: string; title: string; link: string }>(
      `SELECT user_id, kind, title, link FROM kernel.notification WHERE tenant_id = $1 AND kind LIKE 'peo.%' ORDER BY created_at, user_id`,
      [s.tenantId],
    )
  ).rows;

describe('@req("PEO-REQ-041") training notifications', () => {
  it("tells trainees about new training, trainers about training to verify, and trainees when it is complete", async () => {
    const s = await setupTenant(app, admin);
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    const assigned = (await notes(s)).filter((n) => n.kind === "peo.training_assigned");
    expect(assigned).toHaveLength(4);
    const alice = await assignmentOf(admin, rev.revisionId, s.alice);
    const forAlice = assigned.find((n) => n.user_id === s.alice);
    expect(forAlice).toMatchObject({ title: expect.stringMatching(/^Training assigned: RGI-SOP-SCM-007 Rev 00, due \d{4}-\d{2}-\d{2}$/), link: `/training/${alice}` });
    // Redelivery and reconcile do not notify again.
    await docEvent(app, s, "doc.revision.approved", rev);
    expect((await notes(s)).filter((n) => n.kind === "peo.training_assigned")).toHaveLength(4);

    // A failed attempt notifies nobody; a pass notifies trainers other than the trainee.
    await as(app, s, s.trainer, (c) => setQuestionBank(c, { revisionId: rev.revisionId, questions: [{ kind: "true_false", text: "Q", keyTrue: true, marks: 2 }] }));
    await as(app, s, s.alice, async (c) => submitAssessment(c, verifier, { assignmentId: alice, answers: {}, credentials: secret }));
    expect((await notes(s)).filter((n) => n.kind === "peo.training_to_verify")).toEqual([]);
    const ids = await admin.query<{ id: string }>(`SELECT id FROM peo.question WHERE revision_id = $1`, [rev.revisionId]);
    await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: alice, answers: { [ids.rows[0]!.id]: true }, credentials: secret }));
    const toVerify = (await notes(s)).filter((n) => n.kind === "peo.training_to_verify");
    expect(toVerify.map((n) => n.user_id).sort()).toEqual([s.trainer, s.trainer2].sort());
    expect(toVerify[0]).toMatchObject({ title: "Training to verify: RGI-SOP-SCM-007 Rev 00", link: "/training" });

    // A trainer's own pass is not sent to themself.
    const own = await assignmentOf(admin, rev.revisionId, s.trainer);
    await as(app, s, s.trainer, (c) => submitAssessment(c, verifier, { assignmentId: own, answers: { [ids.rows[0]!.id]: true }, credentials: secret }));
    const forOwn = (await notes(s)).filter((n) => n.kind === "peo.training_to_verify").slice(2);
    expect(forOwn.map((n) => n.user_id)).toEqual([s.trainer2]);

    await as(app, s, s.trainer, (c) => verifyTraining(c, verifier, { assignmentId: alice, credentials: secret }));
    expect((await notes(s)).filter((n) => n.kind === "peo.training_completed")).toEqual([
      { user_id: s.alice, kind: "peo.training_completed", title: "Training complete: RGI-SOP-SCM-007 Rev 00", link: `/training/${alice}` },
    ]);
  });

  it("notifies trainers about a read-and-understood acknowledgement", async () => {
    const s = await setupTenant(app, admin);
    const rev = fakeRevision();
    await docEvent(app, s, "doc.revision.approved", rev);
    const bob = await assignmentOf(admin, rev.revisionId, s.bob);
    await as(app, s, s.bob, (c) => acknowledgeTraining(c, verifier, { assignmentId: bob, credentials: secret }));
    expect((await notes(s)).filter((n) => n.kind === "peo.training_to_verify")).toHaveLength(2);
  });
});
