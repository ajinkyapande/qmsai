import { describe, expect, it } from "vitest";
import type { CredentialVerifier } from "../src/esign/signature";
import { GateRegistry } from "../src/gates/registry";
import { assignRole, createUser, defineRole } from "../src/identity/users";
import { withTenant } from "../src/tenancy/with-tenant";
import { parseWorkflowDefinition, publishWorkflowDefinition, type WorkflowDefinitionInput } from "../src/workflow/definition";
import { startWorkflow, transition } from "../src/workflow/engine";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();
const verifier: CredentialVerifier = { verify: async () => ({ ok: true, method: "password" }) };
const DAY = 86_400_000;

const review: WorkflowDefinitionInput = {
  key: "doc.review",
  initial: "draft",
  states: [
    { key: "draft" },
    {
      key: "in_review",
      due: { inDays: 10, assigneePermission: "doc.revision.check", reminderDays: [5, 0], escalateAfterDays: 3, escalateToPermission: "doc.escalate" },
    },
    { key: "approved", due: { inDays: 30, assigneePermission: "doc.revision.check" } },
    { key: "closed", final: true },
  ],
  transitions: [
    { action: "submit", from: ["draft"], to: "in_review", permission: "doc.author" },
    { action: "approve", from: ["in_review"], to: "approved", permission: "doc.revision.check" },
    { action: "close", from: ["approved"], to: "closed", permission: "doc.revision.check" },
  ],
};

describe('@req("KER-REQ-178") workflow states with due dates', () => {
  it("validates the due settings of a state", () => {
    const bad = (due: object) => ({ ...review, states: [{ key: "draft" }, { key: "in_review", due }, { key: "approved" }, { key: "closed", final: true }] });
    expect(() => parseWorkflowDefinition(bad({ inDays: 0, assigneePermission: "p" }) as WorkflowDefinitionInput)).toThrow(/inDays|too_small|>=1/);
    expect(() =>
      parseWorkflowDefinition(bad({ inDays: 5, assigneePermission: "p", escalateAfterDays: 2 }) as WorkflowDefinitionInput),
    ).toThrow(/escalateToPermission/);
  });

  it("schedules on entering a state, replaces on moving on, and completes on reaching a state without a due date", async () => {
    const tenantId = await createTenant(admin);
    const author = await withTenant(app, { tenantId }, async (c) => {
      await defineRole(c, { key: "all", name: "All", permissions: ["doc.author", "doc.revision.check"] });
      const id = await createUser(c, { email: "a@x.example", displayName: "A" });
      await assignRole(c, { userId: id, roleKey: "all", reason: "x" });
      await publishWorkflowDefinition(c, review);
      return id;
    });
    const gates = new GateRegistry();
    const inst = await withTenant(app, { tenantId }, (c) =>
      startWorkflow(c, { workflowKey: "doc.review", recordType: "doc.revision", recordId: "r1" }),
    );
    const items = async () =>
      (
        await admin.query(
          `SELECT kind, record_id, status, assignee_permission, reminder_days, escalate_to_permission,
                  round(extract(epoch FROM (due_at - created_at)) / 86400) AS due_days,
                  round(extract(epoch FROM (escalate_at - due_at)) / 86400) AS escalate_days
           FROM kernel.due_item WHERE tenant_id = $1 ORDER BY created_at`,
          [tenantId],
        )
      ).rows;
    expect(await items()).toEqual([]); // the initial state has no due date

    const act = (action: string) =>
      withTenant(app, { tenantId, userId: author }, (c) => transition(c, { gates, verifier }, { instanceId: inst.id, action }));
    await act("submit");
    expect(await items()).toEqual([
      {
        kind: "workflow.state",
        record_id: inst.id,
        status: "open",
        assignee_permission: "doc.revision.check",
        reminder_days: [5, 0],
        escalate_to_permission: "doc.escalate",
        due_days: "10",
        escalate_days: "3",
      },
    ]);
    await act("approve");
    expect((await items()).map((i) => [i.status, i.due_days, i.reminder_days, i.escalate_days])).toEqual([
      ["done", "10", [5, 0], "3"],
      ["open", "30", [], null],
    ]);
    await act("close");
    expect((await items()).map((i) => i.status)).toEqual(["done", "done"]);

    const { rows } = await admin.query(`SELECT title, link FROM kernel.due_item WHERE tenant_id = $1 ORDER BY created_at LIMIT 1`, [tenantId]);
    expect(rows[0]).toEqual({ title: "doc.review: doc.revision r1 is in_review", link: `/workflow/${inst.id}` });
    void DAY;
  });

  it("schedules a due item when the initial state has a due date", async () => {
    const tenantId = await createTenant(admin);
    await withTenant(app, { tenantId }, (c) =>
      publishWorkflowDefinition(c, { ...review, key: "doc.quick", initial: "in_review" }),
    );
    await withTenant(app, { tenantId }, (c) => startWorkflow(c, { workflowKey: "doc.quick", recordType: "x", recordId: "1" }));
    const { rows } = await admin.query(`SELECT status FROM kernel.due_item WHERE tenant_id = $1`, [tenantId]);
    expect(rows).toEqual([{ status: "open" }]);
  });
});
