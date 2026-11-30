import { describe, expect, it } from "vitest";
import { defineNumberingScheme, nextNumber } from "../src/numbering/numbering";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool(20);

async function tenantWithSopScheme(): Promise<string> {
  const tenantId = await createTenant(admin);
  await withTenant(app, { tenantId }, (c) =>
    defineNumberingScheme(c, { key: "sop", pattern: "RGI-SOP-{DEPT}-{SEQ}", padding: 3 }),
  );
  return tenantId;
}

describe('@req("KER-REQ-110") numbering schemes', () => {
  it("rejects patterns without exactly one {SEQ} and paddings outside 1-10", async () => {
    const tenantId = await createTenant(admin);
    for (const bad of [
      { key: "a", pattern: "RGI-SOP-{DEPT}", padding: 3 },
      { key: "b", pattern: "{SEQ}-{SEQ}", padding: 3 },
      { key: "c", pattern: "X-{SEQ}", padding: 0 },
      { key: "d", pattern: "X-{SEQ}", padding: 11 },
      { key: "e", pattern: "X-{seq}", padding: 3 },
    ]) {
      await expect(withTenant(app, { tenantId }, (c) => defineNumberingScheme(c, bad))).rejects.toThrow(/pattern|padding/);
    }
  });

  it("lets a tenant redefine a scheme (e.g. change padding)", async () => {
    const tenantId = await createTenant(admin);
    const n = await withTenant(app, { tenantId }, async (c) => {
      await defineNumberingScheme(c, { key: "qm", pattern: "RGI-QM-{SEQ}", padding: 2 });
      await defineNumberingScheme(c, { key: "qm", pattern: "RGI-QM-{SEQ}", padding: 3 });
      return nextNumber(c, "qm");
    });
    expect(n).toBe("RGI-QM-001");
  });
});

describe('@req("KER-REQ-111") gap-free numbers', () => {
  it("counts separately per token values and per tenant", async () => {
    const [a, b] = [await tenantWithSopScheme(), await tenantWithSopScheme()];
    const got = await withTenant(app, { tenantId: a }, async (c) => [
      await nextNumber(c, "sop", { DEPT: "SCM" }),
      await nextNumber(c, "sop", { DEPT: "SCM" }),
      await nextNumber(c, "sop", { DEPT: "QA" }),
    ]);
    expect(got).toEqual(["RGI-SOP-SCM-001", "RGI-SOP-SCM-002", "RGI-SOP-QA-001"]);
    expect(await withTenant(app, { tenantId: b }, (c) => nextNumber(c, "sop", { DEPT: "SCM" }))).toBe("RGI-SOP-SCM-001");
  });

  it("does not use up a number when the transaction rolls back", async () => {
    const tenantId = await tenantWithSopScheme();
    await expect(
      withTenant(app, { tenantId }, async (c) => {
        await nextNumber(c, "sop", { DEPT: "SCM" });
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    expect(await withTenant(app, { tenantId }, (c) => nextNumber(c, "sop", { DEPT: "SCM" }))).toBe("RGI-SOP-SCM-001");
  });

  it("stays gap-free and unique under concurrent requests", async () => {
    const tenantId = await tenantWithSopScheme();
    const numbers = await Promise.all(
      Array.from({ length: 15 }, () => withTenant(app, { tenantId }, (c) => nextNumber(c, "sop", { DEPT: "SCM" }))),
    );
    expect([...numbers].sort()).toEqual(Array.from({ length: 15 }, (_, i) => `RGI-SOP-SCM-${String(i + 1).padStart(3, "0")}`));
  });
});

describe('@req("KER-REQ-112") rendering', () => {
  it("keeps all digits when the value outgrows the padding", async () => {
    const tenantId = await createTenant(admin);
    const last = await withTenant(app, { tenantId }, async (c) => {
      await defineNumberingScheme(c, { key: "f", pattern: "F{SEQ}", padding: 1 });
      let n = "";
      for (let i = 0; i < 10; i++) n = await nextNumber(c, "f");
      return n;
    });
    expect(last).toBe("F10");
  });
});

describe('@req("KER-REQ-113") invalid requests', () => {
  it("fails for an unknown scheme and for missing, unknown or malformed tokens", async () => {
    const tenantId = await tenantWithSopScheme();
    const cases: [string, Record<string, string>, RegExp][] = [
      ["nope", {}, /unknown numbering scheme "nope"/],
      ["sop", {}, /missing token DEPT/],
      ["sop", { DEPT: "SCM", EXTRA: "1" }, /unknown token EXTRA/],
      ["sop", { DEPT: "S C M" }, /invalid value for token DEPT/],
    ];
    for (const [key, tokens, error] of cases) {
      await expect(withTenant(app, { tenantId }, (c) => nextNumber(c, key, tokens))).rejects.toThrow(error);
    }
  });
});
