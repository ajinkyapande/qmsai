import { contentHash } from "@qms/kernel";
import { describe, expect, it } from "vitest";
import { acknowledgeTraining, getAssessment, submitAssessment } from "../src/assessment";
import { copyQuestionBank, getQuestionBank, setQuestionBank, type QuestionInput } from "../src/questions";
import { verifyTraining } from "../src/verify";
import { adminPool, appPool, as, assignmentOf, DEFAULT_SETTINGS, docEvent, fakeRevision, secret, setupTenant, verifier, type PeoSetup } from "./helpers";

const admin = adminPool();
const app = appPool();

/** RGI-style bank (QA-002-F03): true/false plus fill-in, 2 marks each (shortened to 5 questions = 10 marks). */
const BANK: QuestionInput[] = [
  { kind: "true_false", text: "Vendors are evaluated once a year.", keyTrue: true, marks: 2 },
  { kind: "true_false", text: "QC reports of at least one supply are enough.", keyTrue: false, marks: 2 },
  { kind: "fill_in", text: "A purchase is made against a ____ order.", accepted: ["Purchase", "Work"], marks: 2 },
  { kind: "true_false", text: "Class A vendors need two approvals.", keyTrue: true, marks: 2 },
  { kind: "fill_in", text: "Goods are inspected after ____.", accepted: ["unloading"], marks: 2 },
];

async function approvedRevision(s: PeoSetup, overrides = {}) {
  const rev = fakeRevision(overrides);
  await docEvent(app, s, "doc.revision.approved", rev);
  return rev;
}

const bankOf = (s: PeoSetup, revisionId: string, questions = BANK) => as(app, s, s.trainer, (c) => setQuestionBank(c, { revisionId, questions }));

async function answersFor(s: PeoSetup, assignmentId: string, userId: string, correct: number) {
  const view = await as(app, s, userId, (c) => getAssessment(c, assignmentId));
  const right = ["true", false, "  purchase ", true, "Unloading"];
  const wrong = ["false", true, "sales", false, "loading"];
  return Object.fromEntries(view.questions.map((q, i) => [q.id, i < correct ? right[i] : wrong[i]]));
}

describe('@req("PEO-REQ-020") question bank per revision', () => {
  it("stores the bank for trainers, refuses missing keys and duplicates, and copies from the previous revision", async () => {
    const s = await setupTenant(app, admin);
    const rev = await approvedRevision(s);
    expect(await bankOf(s, rev.revisionId)).toBe(5);
    const bank = await as(app, s, s.trainer, (c) => getQuestionBank(c, rev.revisionId));
    expect(bank.map((q) => [q.position, q.kind, q.marks])).toEqual([[1, "true_false", 2], [2, "true_false", 2], [3, "fill_in", 2], [4, "true_false", 2], [5, "fill_in", 2]]);
    expect(bank[2]).toMatchObject({ accepted: ["Purchase", "Work"] });
    await expect(bankOf(s, rev.revisionId, [{ kind: "true_false", text: "No key" } as unknown as QuestionInput])).rejects.toThrow();
    await expect(bankOf(s, rev.revisionId, [{ kind: "fill_in", text: "No answer", accepted: [], marks: 2 }])).rejects.toThrow();
    await expect(bankOf(s, rev.revisionId, [BANK[0]!, { ...BANK[0]!, text: "  vendors are  EVALUATED once a year. " }])).rejects.toThrow(/duplicate question/);
    await expect(as(app, s, s.alice, (c) => getQuestionBank(c, rev.revisionId))).rejects.toThrow(/peo.assessment.author/);
    await expect(bankOf(s, fakeRevision().revisionId)).rejects.toThrow(/not known to training/);

    const next = await approvedRevision(s, { documentId: rev.documentId, revisionNo: 1, changeType: "substantive" });
    expect(await as(app, s, s.trainer, (c) => copyQuestionBank(c, next.revisionId))).toBe(5);
    const first = await approvedRevision(s);
    await expect(as(app, s, s.trainer, (c) => copyQuestionBank(c, first.revisionId))).rejects.toThrow(/no question bank to copy/);
    const firstNext = await approvedRevision(s, { documentId: first.documentId, revisionNo: 1 });
    await expect(as(app, s, s.trainer, (c) => copyQuestionBank(c, firstNext.revisionId))).rejects.toThrow(/no question bank to copy/);
    const audit = await admin.query(`SELECT after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'peo.questions.set' ORDER BY seq`, [s.tenantId]);
    expect(audit.rows[0].after).toEqual({ questions: 5, totalMarks: 10 });
  });

  it("locks the bank after the first attempt and refuses closed revisions", async () => {
    const s = await setupTenant(app, admin);
    const rev = await approvedRevision(s);
    await bankOf(s, rev.revisionId);
    const id = await assignmentOf(admin, rev.revisionId, s.alice);
    await as(app, s, s.alice, async (c) => submitAssessment(c, verifier, { assignmentId: id, answers: await answersFor(s, id, s.alice, 5), credentials: secret }));
    await expect(bankOf(s, rev.revisionId)).rejects.toThrow(/locked/);
    await docEvent(app, s, "doc.revision.obsoleted", { documentId: rev.documentId, revisionId: rev.revisionId, reason: "x" });
    await expect(as(app, s, s.trainer, (c) => copyQuestionBank(c, rev.revisionId))).rejects.toThrow(/superseded or obsolete/);
  });
});

describe('@req("PEO-REQ-021") the trainee takes the assessment', () => {
  it("never shows the key, grades automatically, keeps each signed attempt and enforces the attempt limit", async () => {
    const s = await setupTenant(app, admin);
    const rev = await approvedRevision(s);
    await bankOf(s, rev.revisionId);
    const id = await assignmentOf(admin, rev.revisionId, s.alice);
    const view = await as(app, s, s.alice, (c) => getAssessment(c, id));
    expect(view).toMatchObject({ mode: "assessment", docNumber: "RGI-SOP-SCM-007", revisionNo: 0, status: "open", passMarkPercent: 80, attemptsLeft: 2 });
    const serialized = JSON.stringify(view);
    expect(serialized).not.toMatch(/keyTrue|accepted|Purchase|unloading/);

    const failed = await as(app, s, s.alice, async (c) => submitAssessment(c, verifier, { assignmentId: id, answers: await answersFor(s, id, s.alice, 3), credentials: secret }));
    expect(failed).toEqual({ ok: true, attemptNo: 1, passed: false, score: 6, maxScore: 10, percent: 60 });
    const badSig = await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: { password: "x" } }));
    expect(badSig).toMatchObject({ ok: false, code: "signature_rejected" });
    const passed = await as(app, s, s.alice, async (c) => submitAssessment(c, verifier, { assignmentId: id, answers: await answersFor(s, id, s.alice, 4), credentials: secret }));
    expect(passed).toEqual({ ok: true, attemptNo: 2, passed: true, score: 8, maxScore: 10, percent: 80 });
    expect(await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: secret }))).toMatchObject({ ok: false, code: "already_passed" });

    const rows = await admin.query(`SELECT attempt_no, kind, score, max_score, percent, pass_mark_percent, passed, answers, signature_id FROM peo.attempt WHERE assignment_id = $1 ORDER BY attempt_no`, [id]);
    expect(rows.rows.map((r) => [r.attempt_no, r.score, r.percent, r.pass_mark_percent, r.passed])).toEqual([[1, 6, "60.00", 80, false], [2, 8, "80.00", 80, true]]);
    const sig = await admin.query(`SELECT meaning, user_id, content_hash FROM kernel.signature WHERE id = $1`, [rows.rows[1].signature_id]);
    expect(sig.rows[0]).toEqual({
      meaning: "Trained — assessment submitted",
      user_id: s.alice,
      content_hash: contentHash({ assignmentId: id, revisionId: rev.revisionId, attemptNo: 2, kind: "assessment", answers: rows.rows[1].answers }),
    });
    await expect(admin.query(`UPDATE peo.attempt SET passed = true WHERE assignment_id = $1`, [id])).rejects.toThrow();
    await expect(admin.query(`DELETE FROM peo.attempt WHERE assignment_id = $1`, [id])).rejects.toThrow();

    const bobId = await assignmentOf(admin, rev.revisionId, s.bob);
    for (let i = 0; i < 2; i++) {
      await as(app, s, s.bob, (c) => submitAssessment(c, verifier, { assignmentId: bobId, answers: {}, credentials: secret }));
    }
    expect(await as(app, s, s.bob, (c) => getAssessment(c, bobId))).toMatchObject({ attemptsLeft: 0 });
    expect(await as(app, s, s.bob, (c) => submitAssessment(c, verifier, { assignmentId: bobId, answers: {}, credentials: secret }))).toMatchObject({ ok: false, code: "attempts_exhausted" });
  });

  it("allows unlimited attempts when configured, and refuses other people's, closed and unconfigured training", async () => {
    const s = await setupTenant(app, admin, { ...DEFAULT_SETTINGS, maxAttempts: null });
    const rev = await approvedRevision(s);
    await bankOf(s, rev.revisionId);
    const id = await assignmentOf(admin, rev.revisionId, s.alice);
    for (let i = 0; i < 3; i++) await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: secret }));
    expect(await as(app, s, s.alice, (c) => getAssessment(c, id))).toMatchObject({ attemptsLeft: null, attempts: [{ attemptNo: 1, score: 0 }, { attemptNo: 2 }, { attemptNo: 3 }] });
    await expect(as(app, s, s.bob, (c) => getAssessment(c, id))).rejects.toThrow(/another person's training/);
    await expect(as(app, s, s.bob, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: secret }))).rejects.toThrow(/another person's training/);
    await expect(as(app, s, undefined, (c) => getAssessment(c, id))).rejects.toThrow(/no signed-in user/);
    await expect(as(app, s, s.alice, (c) => getAssessment(c, fakeRevision().revisionId))).rejects.toThrow(/not found/);
    await docEvent(app, s, "doc.revision.superseded", { documentId: rev.documentId, revisionId: rev.revisionId, supersededByRevisionId: fakeRevision().revisionId });
    expect(await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: secret }))).toMatchObject({ ok: false, code: "not_open" });

    await admin.query(`DELETE FROM peo.settings WHERE tenant_id = $1`, [s.tenantId]);
    await expect(as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: secret }))).rejects.toThrow(/not configured/);
    expect(await as(app, s, s.alice, (c) => getAssessment(c, id))).toMatchObject({ passMarkPercent: null, attemptsLeft: null });
  });
});

describe('@req("PEO-REQ-022") read and understood without a question bank', () => {
  it("lets the trainee acknowledge a revision without questions, and only then", async () => {
    const s = await setupTenant(app, admin);
    const rev = await approvedRevision(s);
    const id = await assignmentOf(admin, rev.revisionId, s.alice);
    expect(await as(app, s, s.alice, (c) => getAssessment(c, id))).toMatchObject({ mode: "acknowledgement", questions: [] });
    expect(await as(app, s, s.alice, (c) => submitAssessment(c, verifier, { assignmentId: id, answers: {}, credentials: secret }))).toMatchObject({ ok: false, code: "no_questions" });
    expect(await as(app, s, s.alice, (c) => acknowledgeTraining(c, verifier, { assignmentId: id, credentials: secret }))).toEqual({
      ok: true, attemptNo: 1, passed: true, score: null, maxScore: null, percent: null,
    });
    expect(await as(app, s, s.alice, (c) => acknowledgeTraining(c, verifier, { assignmentId: id, credentials: secret }))).toMatchObject({ ok: false, code: "already_passed" });
    const withBank = await approvedRevision(s);
    await bankOf(s, withBank.revisionId);
    const other = await assignmentOf(admin, withBank.revisionId, s.alice);
    expect(await as(app, s, s.alice, (c) => acknowledgeTraining(c, verifier, { assignmentId: other, credentials: secret }))).toMatchObject({ ok: false, code: "assessment_required" });
    const sig = await admin.query(`SELECT meaning FROM kernel.signature WHERE tenant_id = $1 AND record_id = $2`, [s.tenantId, id]);
    expect(sig.rows).toEqual([{ meaning: "Read and understood" }]);
  });
});

describe('@req("PEO-REQ-023") the trainer verifies', () => {
  it("completes the assignment with a signature, closes the due item and publishes the event; never self-verified", async () => {
    const s = await setupTenant(app, admin);
    const rev = await approvedRevision(s);
    await bankOf(s, rev.revisionId);
    const id = await assignmentOf(admin, rev.revisionId, s.alice);
    const verify = (userId: string, password = "secret", assignmentId = id) =>
      as(app, s, userId, (c) => verifyTraining(c, verifier, { assignmentId, credentials: { password } }));
    expect(await verify(s.trainer)).toMatchObject({ ok: false, code: "not_passed" });
    await as(app, s, s.alice, async (c) => submitAssessment(c, verifier, { assignmentId: id, answers: await answersFor(s, id, s.alice, 5), credentials: secret }));
    await expect(verify(s.alice)).rejects.toThrow(/permission denied: peo.training.verify/);
    expect(await verify(s.trainer, "wrong")).toMatchObject({ ok: false, code: "signature_rejected" });
    expect(await verify(s.trainer)).toEqual({ ok: true });
    expect(await verify(s.trainer2)).toMatchObject({ ok: false, code: "not_open" });

    const a = await admin.query(`SELECT status, completed_at FROM peo.assignment WHERE id = $1`, [id]);
    expect(a.rows[0].status).toBe("completed");
    expect(a.rows[0].completed_at).not.toBeNull();
    const due = await admin.query(`SELECT status FROM kernel.due_item WHERE record_id = $1`, [id]);
    expect(due.rows).toEqual([{ status: "done" }]);
    const ev = await admin.query(`SELECT payload FROM kernel.outbox WHERE tenant_id = $1 AND type = 'peo.training.completed'`, [s.tenantId]);
    expect(ev.rows.map((r) => r.payload)).toEqual([
      { assignmentId: id, userId: s.alice, documentId: rev.documentId, revisionId: rev.revisionId, docNumber: rev.docNumber, revisionNo: 0 },
    ]);
    await expect(admin.query(`DELETE FROM peo.verification WHERE assignment_id = $1`, [id])).rejects.toThrow();

    // A trainer's own training needs another trainer (Q-061).
    const own = await assignmentOf(admin, rev.revisionId, s.trainer);
    await as(app, s, s.trainer, async (c) => submitAssessment(c, verifier, { assignmentId: own, answers: await answersFor(s, own, s.trainer, 5), credentials: secret }));
    expect(await verify(s.trainer, "secret", own)).toMatchObject({ ok: false, code: "self_verification" });
    expect(await verify(s.trainer2, "secret", own)).toEqual({ ok: true });
  });
});

