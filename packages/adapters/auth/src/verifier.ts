import type { CredentialVerifier } from "@qms/kernel";
import { verifyPassword } from "better-auth/crypto";
import type pg from "pg";

/**
 * CredentialVerifier for the signed-in user (AUTH-REQ-002): re-checks the password against the stored hash.
 * The kernel only signs for the transaction's user, and the app maps that user from the session's e-mail,
 * so the verifier is created per request for that e-mail.
 */
export function passwordVerifier(authPool: pg.Pool, email: string): CredentialVerifier {
  return {
    verify: async (_userId, credentials) => {
      const { rows } = await authPool.query<{ password: string }>(
        `SELECT a.password FROM qms_auth.account a JOIN qms_auth."user" u ON u.id = a."userId"
         WHERE lower(u.email) = lower($1) AND a."providerId" = 'credential' AND a.password IS NOT NULL`,
        [email],
      );
      const hash = rows[0]?.password;
      const ok = hash !== undefined && (await verifyPassword({ hash, password: credentials.password }));
      return { ok, method: "password" };
    },
  };
}
