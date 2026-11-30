import { describe, expect, it } from "vitest";
import { acknowledgeTraining } from "../src/assessment";
import { trainingStatus } from "../src/gate";
import { verifyTraining } from "../src/verify";
import { adminPool, appPool, as, assignmentOf, DEFAULT_SETTINGS, docEvent, fakeRevision, secret, setupTenant, verifier, type PeoSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

const evaluate = (s: PeoSetup, context: Record<string, unknown>) =>
  as(app, s, undefined, (c) => s.gates.evaluate(c, "doc.revision.make_effective", context));

async function train(s: PeoSetup, revisionId: string, userId: string, trainerId: string) {
  const id = await assignmentOf(admin, revisionId, userId);
  await as(app, s, userId, (c) => acknowledgeTraining(c, verifier, { assignmentId: id, credentials: secret }));
  await as(app, s, trainerId, (c) => verifyTraining(c, verifier, { assignmentId: id, credentials: secret }));
}

describe('@req("PEO-REQ-030") revisions become effective only after training, if the tenant says so', () => {
  it("fails while anyone the matrix names is untrained, naming them, then passes", async () => {
    const s = await setupTenant(app, admin, { ...DEFAULT_SETTINGS, effectivityRequiresTraining: true });
    const rev = fakeRevision();
    expect(await evaluate(s, { revisionId: rev.revisionId, trainingRequired: true })).toMatchObject({
      outcome: "fail",
      checks: [{ provider: "peo.trained", outcome: "fail", reason: "training has not been assigned yet" }],
    });
    await docEvent(app, s, "doc.revision.approved", rev);
    const blocked = await evaluate(s, { revisionId: rev.revisionId, trainingRequired: true });
    expect(blocked.checks[0]?.reason).toBe("not yet trained: alice, bob, trainer, trainer2");
    await train(s, rev.revisionId, s.alice, s.trainer);
    await train(s, rev.revisionId, s.bob, s.trainer);
    await train(s, rev.revisionId, s.trainer, s.trainer2);
    expect((await evaluate(s, { revisionId: rev.revisionId, trainingRequired: true })).checks[0]?.reason).toBe("not yet trained: trainer2");
    await train(s, rev.revisionId, s.trainer2, s.trainer);
    expect(await evaluate(s, { revisionId: rev.revisionId, trainingRequired: true })).toMatchObject({ outcome: "pass" });
  });

  it("passes when the tenant does not require it or the revision needs no training; fails when unconfigured", async () => {
    const s = await setupTenant(app, admin);
    expect((await evaluate(s, { revisionId: fakeRevision().revisionId, trainingRequired: true })).outcome).toBe("pass");
    const strict = await setupTenant(app, admin, { ...DEFAULT_SETTINGS, effectivityRequiresTraining: true });
    expect((await evaluate(strict, { revisionId: fakeRevision().revisionId, trainingRequired: false })).outcome).toBe("pass");
    const none = await setupTenant(app, admin, null);
    expect(await evaluate(none, { revisionId: fakeRevision().revisionId, trainingRequired: true })).toMatchObject({
      outcome: "fail",
      checks: [{ reason: "training is not configured for this tenant" }],
    });
  });
});

describe('@req("PEO-REQ-030") training status port', () => {
  it("reports a user's training on the document's current effective revision", async () => {
    const s = await setupTenant(app, admin);
    const rev = fakeRevision();
    const status = (userId: string) => as(app, s, undefined, (c) => trainingStatus(c, { userId, documentId: rev.documentId }));
    expect(await status(s.alice)).toEqual({ status: "no_effective_revision", revisionId: null });
    await docEvent(app, s, "doc.revision.effective", { ...rev, previousRevisionId: null });
    expect(await status(s.alice)).toEqual({ status: "in_training", revisionId: rev.revisionId });
    await train(s, rev.revisionId, s.alice, s.trainer);
    expect(await status(s.alice)).toEqual({ status: "trained", revisionId: rev.revisionId });
    expect(await status(s.outsider)).toEqual({ status: "not_assigned", revisionId: rev.revisionId });
    const plain = fakeRevision({ trainingRequired: false });
    await docEvent(app, s, "doc.revision.effective", { ...plain, previousRevisionId: null });
    expect(await as(app, s, undefined, (c) => trainingStatus(c, { userId: s.alice, documentId: plain.documentId }))).toEqual({
      status: "not_required",
      revisionId: plain.revisionId,
    });
  });
});
