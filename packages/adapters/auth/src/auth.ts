import { betterAuth, type BetterAuthOptions } from "better-auth";
import pg from "pg";

/**
 * Pool for Better Auth, whose tables live in the "qms_auth" schema (AUTH-REQ-001, 005).
 * "connection": sets search_path per connection (direct connections, local development).
 * "role": relies on the login role's own search_path (ALTER ROLE ... SET search_path = qms_auth), needed behind
 * transaction-mode poolers that do not pass connection options.
 */
export function createAuthPool(connectionString: string, searchPath: "connection" | "role" = "connection"): pg.Pool {
  return new pg.Pool(searchPath === "connection" ? { connectionString, options: "-c search_path=qms_auth" } : { connectionString });
}

export interface AuthConfig {
  authPool: pg.Pool;
  /** Long random secret (BETTER_AUTH_SECRET). */
  secret: string;
  baseURL: string;
  /** Framework plugins, e.g. nextCookies() in the Next.js app. */
  plugins: NonNullable<BetterAuthOptions["plugins"]>;
  /** False in deployed apps: only provisioned users can sign in (AUTH-REQ-004). */
  allowSignUp: boolean;
}

/** Better Auth instance with e-mail + password, identity stored in our own Postgres (ADR-0002). */
export function createAuth(config: AuthConfig) {
  return betterAuth({
    database: config.authPool,
    secret: config.secret,
    baseURL: config.baseURL,
    emailAndPassword: { enabled: true, disableSignUp: !config.allowSignUp },
    // ARCHITECTURE §11 proposes a 12 h absolute session; idle timeout and MFA follow with Q-056.
    session: { expiresIn: 12 * 60 * 60 },
    plugins: config.plugins,
  });
}
