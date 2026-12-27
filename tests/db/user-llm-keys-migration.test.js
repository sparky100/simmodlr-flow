// The access rules of 20261227120000_user_llm_keys.sql, asserted against its
// source (the same approach as llm-usage-migration.test.js). The key lives in
// Vault; the browser may only see that a key exists and its last four
// characters; only the service role (llm-proxy) can store, read or remove it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(new URL("../../supabase/migrations/20261227120000_user_llm_keys.sql", import.meta.url), "utf8");
const CODE = SQL.replace(/--.*$/gm, "");

describe("user_llm_keys", () => {
  it("never stores the key itself: no key or secret text column, only a Vault id and the last four characters", () => {
    expect(CODE).not.toMatch(/\b(api_?key|key|secret|token)\s+text/i);
    expect(CODE).toMatch(/secret_id\s+uuid/);
    expect(CODE).toMatch(/last4\s+text/);
  });

  it("is locked down: RLS on, a user reads only their own row, and secret_id is not readable", () => {
    expect(CODE).toMatch(/enable row level security/i);
    expect(CODE).toMatch(/for select to authenticated\s+using \(\(select auth\.uid\(\)\) = user_id\)/i);
    expect(CODE).toMatch(/revoke all on public\.user_llm_keys from anon, authenticated/i);
    expect(CODE).toMatch(/grant select \(user_id, provider, last4, checked_at\) on public\.user_llm_keys to authenticated/i);
    expect(CODE).not.toMatch(/for (insert|update|delete)/i);
  });

  for (const fn of ["save_user_llm_key", "get_user_llm_key", "remove_user_llm_key"]) {
    it(`${fn} checks its caller inside, fails closed, and only the service role can run it`, () => {
      const body = CODE.slice(CODE.indexOf(`FUNCTION public.${fn}`));
      expect(body.slice(0, 700)).toMatch(/security definer set search_path = ''/i);
      expect(body.slice(0, 900)).toMatch(/\(select auth\.role\(\)\) is distinct from 'service_role'/i);
      expect(CODE).toMatch(new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated`, "i"));
      expect(CODE).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role`, "i"));
    });
  }
});
