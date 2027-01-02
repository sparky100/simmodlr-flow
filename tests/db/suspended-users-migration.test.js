// Source checks for 20270102120000_suspended_users_locked_out.sql. Behaviour is
// exercised against real RLS in tests/integration/db/suspended-users.test.js.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../../supabase/migrations/20270102120000_suspended_users_locked_out.sql", import.meta.url),
  "utf8",
);
const CODE = SQL.replace(/--.*$/gm, "");

describe("suspended users lock-out policies", () => {
  it("covers every Flow data table", () => {
    for (const t of ["des_models", "simulation_runs", "model_versions", "model_schedules", "experiments", "studies", "scenarios", "share_links", "published_models"]) {
      expect(CODE).toContain(`'${t}'`);
    }
  });
  it("leaves profiles and feedback alone so the suspension screen still works", () => {
    expect(CODE).not.toMatch(/'profiles'|'feedback'/);
  });
  it("is restrictive, for authenticated only, and fail-closed", () => {
    expect(CODE).toMatch(/as restrictive for all to authenticated/i);
    expect(CODE).toMatch(/is_user_suspended\(\(select auth\.uid\(\)\)\)\) is not true/i);
    expect(CODE).toMatch(/with check/i);
  });
  it("is idempotent", () => {
    expect(CODE).toMatch(/drop policy if exists "Suspended users locked out"/i);
  });
});
