import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(new URL("../../supabase/migrations/20261227140000_ai_access_policy.sql", import.meta.url), "utf8");
const CODE = SQL.replace(/--.*$/gm, "");

describe("user_ai_overrides", () => {
  it("allows only the modes the proxy understands, with bounded extensions", () => {
    expect(CODE).toMatch(/mode\s+text CHECK \(mode IS NULL OR mode IN \('free', 'key_required', 'blocked'\)\)/);
    expect(CODE).toMatch(/extra_requests integer NOT NULL DEFAULT 0 CHECK \(extra_requests BETWEEN 0 AND 10000\)/);
    expect(CODE).toMatch(/extra_days\s+integer NOT NULL DEFAULT 0 CHECK \(extra_days BETWEEN 0 AND 3650\)/);
  });
  it("is admin-only: RLS on, one admin policy, nothing for anon", () => {
    expect(CODE).toMatch(/ENABLE ROW LEVEL SECURITY/i);
    expect(CODE).toMatch(/FOR ALL TO authenticated\s+USING \(public\.is_admin\(\(SELECT auth\.uid\(\)\)\)\)\s+WITH CHECK \(public\.is_admin\(\(SELECT auth\.uid\(\)\)\)\)/);
    expect(CODE).toMatch(/REVOKE ALL ON public\.user_ai_overrides FROM anon, authenticated/);
  });
  it("is removed with the user", () => {
    expect(CODE).toMatch(/user_id\s+uuid PRIMARY KEY REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
  });
});
