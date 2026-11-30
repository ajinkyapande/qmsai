import { describe, expect, it } from "vitest";
import { canonicalJson, contentHash } from "../src/esign/canonical";
import { signRecord, verifySignatureBinding, type CredentialVerifier } from "../src/esign/signature";
import { createUser, setUserStatus } from "../src/identity/users";
import { withTenant } from "../src/tenancy/with-tenant";
import { adminPool, appPool, createTenant } from "./helpers";

const admin = adminPool();
const app = appPool();

/** Test double for the auth library: password "secret" is correct; an OTP upgrades the method. */
const verifier: CredentialVerifier = {
  verify: async (_userId, c) => ({ ok: c.password === "secret", method: c.otp ? "password+totp" : "password" }),
};

const revision = { docNumber: "RGI-SOP-SCM-007", revision: 2, sections: { purpose: "Evaluate vendors" } };

async function tenantWithUser(): Promise<{ tenantId: string; userId: string }> {
  const tenantId = await createTenant(admin);
  const userId = await withTenant(app, { tenantId }, (c) => createUser(c, { email: "qa@x.example", displayName: "QA" }));
  return { tenantId, userId };
}

function sign(c: Parameters<typeof signRecord>[0], password: string, extra: { otp?: string; reason?: string } = {}) {
  return signRecord(c, verifier, {
    credentials: extra.otp ? { password, otp: extra.otp } : { password },
    meaning: "Approved for issue",
    ...(extra.reason ? { reason: extra.reason } : {}),
    recordType: "doc.revision",
    recordId: "rev-1",
    recordVersion: 2,
    content: revision,
  });
}

describe('@req("KER-REQ-145") canonical content hash', () => {
  it("gives the same text and hash regardless of key order, and differs when content differs", () => {
    const a = { b: [1, { y: 2, x: null }], a: "é", c: true };
    const b = { c: true, a: "é", b: [1, { x: null, y: 2 }] };
    expect(canonicalJson(a)).toBe('{"a":"é","b":[1,{"x":null,"y":2}],"c":true}');
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(contentHash(a)).toBe(contentHash(b));
    expect(contentHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(contentHash({ ...a, c: false })).not.toBe(contentHash(a));
    expect(canonicalJson("text")).toBe('"text"');
  });
});

describe('@req("KER-REQ-140") signing requires the active, re-verified signed-in user', () => {
  it("signs for the transaction's user when the credentials are correct", async () => {
    const { tenantId, userId } = await tenantWithUser();
    const result = await withTenant(app, { tenantId, userId }, (c) => sign(c, "secret"));
    expect(result).toMatchObject({ ok: true, contentHash: contentHash(revision) });
  });

  it("refuses without a signed-in user, for an inactive user, and for wrong credentials", async () => {
    const { tenantId, userId } = await tenantWithUser();
    expect(await withTenant(app, { tenantId }, (c) => sign(c, "secret"))).toEqual({ ok: false, reason: "no_user" });
    expect(await withTenant(app, { tenantId, userId }, (c) => sign(c, "wrong"))).toEqual({
      ok: false,
      reason: "invalid_credentials",
    });
    await withTenant(app, { tenantId }, (c) => setUserStatus(c, { userId, status: "disabled", reason: "Left" }));
    expect(await withTenant(app, { tenantId, userId }, (c) => sign(c, "secret"))).toEqual({
      ok: false,
      reason: "user_inactive",
    });
    // A user id that does not exist in this tenant is treated like an inactive user.
    expect(
      await withTenant(app, { tenantId, userId: "22222222-2222-4222-8222-222222222222" }, (c) => sign(c, "secret")),
    ).toEqual({ ok: false, reason: "user_inactive" });
  });

  it("requires a meaning", async () => {
    const { tenantId, userId } = await tenantWithUser();
    await expect(
      withTenant(app, { tenantId, userId }, (c) =>
        signRecord(c, verifier, {
          credentials: { password: "secret" },
          meaning: "  ",
          recordType: "doc.revision",
          recordId: "r",
          recordVersion: 1,
          content: {},
        }),
      ),
    ).rejects.toThrow(/meaning/);
  });
});

describe('@req("KER-REQ-141") signature content', () => {
  it("stores signer, time, meaning, reason, record reference, content hash and method", async () => {
    const { tenantId, userId } = await tenantWithUser();
    const result = await withTenant(app, { tenantId, userId }, (c) =>
      sign(c, "secret", { otp: "123456", reason: "Reviewed against ISO 13485 4.2.4" }),
    );
    if (!result.ok) throw new Error("expected success");
    const { rows } = await admin.query(`SELECT * FROM kernel.signature WHERE id = $1`, [result.signatureId]);
    expect(rows[0]).toMatchObject({
      tenant_id: tenantId,
      user_id: userId,
      meaning: "Approved for issue",
      reason: "Reviewed against ISO 13485 4.2.4",
      record_type: "doc.revision",
      record_id: "rev-1",
      record_version: 2,
      content_hash: contentHash(revision),
      auth_method: "password+totp",
    });
    expect(rows[0].signed_at).toBeInstanceOf(Date);
    const audit = await admin.query(
      `SELECT action, after FROM kernel.audit_event WHERE tenant_id = $1 AND action = 'kernel.esign.signed'`,
      [tenantId],
    );
    expect(audit.rows[0].after).toMatchObject({ signature_id: result.signatureId, meaning: "Approved for issue" });
  });

  it("stores no reason when none is given", async () => {
    const { tenantId, userId } = await tenantWithUser();
    const result = await withTenant(app, { tenantId, userId }, (c) => sign(c, "secret"));
    if (!result.ok) throw new Error("expected success");
    const { rows } = await admin.query(`SELECT reason, auth_method FROM kernel.signature WHERE id = $1`, [result.signatureId]);
    expect(rows[0]).toEqual({ reason: null, auth_method: "password" });
  });
});

describe('@req("KER-REQ-142") rejected attempts are audited', () => {
  it("writes an audit event and no signature", async () => {
    const { tenantId, userId } = await tenantWithUser();
    await withTenant(app, { tenantId, userId }, (c) => sign(c, "wrong"));
    const sig = await admin.query(`SELECT 1 FROM kernel.signature WHERE tenant_id = $1`, [tenantId]);
    expect(sig.rows).toHaveLength(0);
    const audit = await admin.query(
      `SELECT actor_user_id, reason, record_type, record_id FROM kernel.audit_event
       WHERE tenant_id = $1 AND action = 'kernel.esign.rejected'`,
      [tenantId],
    );
    expect(audit.rows).toEqual([{ actor_user_id: userId, reason: "invalid_credentials", record_type: "doc.revision", record_id: "rev-1" }]);
  });
});

describe('@req("KER-REQ-143") signatures are permanent', () => {
  it("rejects UPDATE and DELETE for the runtime role and the owner", async () => {
    const { tenantId, userId } = await tenantWithUser();
    await withTenant(app, { tenantId, userId }, (c) => sign(c, "secret"));
    await expect(
      withTenant(app, { tenantId }, (c) => c.query(`UPDATE kernel.signature SET meaning = 'x'`)),
    ).rejects.toThrow(/permission denied/);
    await expect(admin.query(`UPDATE kernel.signature SET meaning = 'x' WHERE tenant_id = $1`, [tenantId])).rejects.toThrow(/append-only/);
    await expect(admin.query(`DELETE FROM kernel.signature WHERE tenant_id = $1`, [tenantId])).rejects.toThrow(/append-only/);
  });
});

describe('@req("KER-REQ-144") signature binding', () => {
  it("matches the unchanged content and not changed content", async () => {
    const { tenantId, userId } = await tenantWithUser();
    const outcome = await withTenant(app, { tenantId, userId }, async (c) => {
      const r = await sign(c, "secret");
      if (!r.ok) throw new Error("expected success");
      return [
        await verifySignatureBinding(c, r.signatureId, { ...revision }),
        await verifySignatureBinding(c, r.signatureId, { ...revision, revision: 3 }),
      ];
    });
    expect(outcome).toEqual([true, false]);
  });

  it("fails for an unknown signature id", async () => {
    const { tenantId } = await tenantWithUser();
    await expect(
      withTenant(app, { tenantId }, (c) => verifySignatureBinding(c, "33333333-3333-4333-8333-333333333333", {})),
    ).rejects.toThrow(/unknown signature/);
  });
});
