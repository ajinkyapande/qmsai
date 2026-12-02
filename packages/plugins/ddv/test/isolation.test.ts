import { describe, expect, it } from "vitest";
import { createProject, getProject, listProjects } from "../src/design";
import { adminPool, appPool, as, setupTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

describe('@req("DDV-REQ-012") tenant isolation', () => {
  it("never shows one tenant's projects to another", async () => {
    const a = await setupTenant(app, admin);
    const b = await setupTenant(app, admin);
    const plan = { stages: [{ name: "Concept", reviewPoint: false }], responsibilities: "r", resources: "r" };
    const { projectId } = await as(app, a, a.manager, (c) => createProject(c, { name: "A", intendedUse: "u", managerUserId: a.manager, plan }));
    expect(await as(app, b, b.manager, listProjects)).toEqual([]);
    await expect(as(app, b, b.manager, (c) => getProject(c, projectId))).rejects.toThrow(/unknown design project/);
    expect((await as(app, a, a.manager, listProjects)).map((p) => p.name)).toEqual(["A"]);
  });
});
