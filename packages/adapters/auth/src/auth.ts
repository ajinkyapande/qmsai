import { betterAuth, type BetterAuthOptions } from "better-auth";
import pg from "pg";

/** Pool for Better Auth: same runtime role, but its tables live in the "auth" schema (AUTH-REQ-001). */
export function createAuthPool(connectionString: string): pg.Pool {
  return new pg.Pool({ connectionString, options: "-c search_path=auth" });
}

export interface AuthConfig {
  authPool: pg.Pool;
  /** Long random secret (BETTER_AUTH_SECRET). */
  secret: string;
  baseURL: string;
  /** Framework plugins, e.g. nextCookies() in the Next.js app. */
  plugins: NonNullable<BetterAuthOptions["plugins"]>;
}

/** Better Auth instance with e-mail + password, identity stored in our own Postgres (ADR-0002). */
export function createAuth(config: AuthConfig) {
  return betterAuth({
    database: config.authPool,
    secret: config.secret,
    baseURL: config.baseURL,
    emailAndPassword: { enabled: true },
    // ARCHITECTURE §11 proposes a 12 h absolute session; idle timeout and MFA follow with Q-056.
    session: { expiresIn: 12 * 60 * 60 },
    plugins: config.plugins,
  });
}
