import { describe, expect, it } from "vitest";
import { MGT_CHANGE_WORKFLOW, mgtManifest } from "../src/index";

describe('@req("MGT-REQ-008") manifest', () => {
  it("declares MGT's permissions, workflow, events and gates", () => {
    expect(mgtManifest.permissions.map((p) => p.key)).toEqual(["mgt.admin", "mgt.change.raise", "mgt.change.assess", "mgt.change.approve", "mgt.policy.approve", "mgt.objective.manage", "mgt.org.manage", "mgt.org.approve", "mgt.comm.log", "mgt.review.prepare", "mgt.review.approve"]);
    expect(mgtManifest.workflows).toEqual([MGT_CHANGE_WORKFLOW.key, "mgt.review"]);
    expect(mgtManifest.events.subscribes).toEqual(["doc.revision.effective"]);
    expect(mgtManifest.migrationsDir).toMatch(/mgt\/migrations$/);
  });
});
