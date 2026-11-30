import { describe, expect, it } from "vitest";
import { loadConfig, loadMigrationConfig } from "../src/config";

describe('@req("KER-REQ-032") runtime configuration', () => {
  it("returns the database URL when it is valid", () => {
    expect(loadConfig({ DATABASE_URL: "postgresql://u:p@localhost:5433/qms" })).toEqual({
      databaseUrl: "postgresql://u:p@localhost:5433/qms",
    });
  });

  it("stops with a clear error when DATABASE_URL is missing", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it("stops with a clear error when DATABASE_URL is not a postgres URL", () => {
    expect(() => loadConfig({ DATABASE_URL: "http://example.com" })).toThrow(/DATABASE_URL/);
  });

  it("validates the migration URL separately", () => {
    expect(loadMigrationConfig({ MIGRATION_DATABASE_URL: "postgres://localhost/qms" })).toEqual({
      migrationDatabaseUrl: "postgres://localhost/qms",
    });
    expect(() => loadMigrationConfig({})).toThrow(/MIGRATION_DATABASE_URL/);
  });
});
