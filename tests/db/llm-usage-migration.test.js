// The shape and access rules of 20261227090000_llm_usage.sql, asserted against
// its source. The edge function writes with the service role; only admins read.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildUsageRow } from "../../supabase/functions/llm-proxy/usage.ts";

const SQL = readFileSync(new URL("../../supabase/migrations/20261227090000_llm_usage.sql", import.meta.url), "utf8");
const CODE = SQL.replace(/--.*$/gm, "");

describe("llm_usage table", () => {
  it("has a column for every field the edge function writes (round trip)", () => {
    const row = buildUsageRow({
      userId: "u", feature: "help", body: { app: "lens" }, kind: "narrative", model: "m", maxTokens: 800, streamed: true,
      usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 },
    });
    for (const column of Object.keys(row)) expect(CODE).toMatch(new RegExp(`\\b${column}\\s+(uuid|text|integer|boolean)`));
  });

  it("stores counts only: no prompt, reply or content column", () => {
    expect(CODE).not.toMatch(/\b(prompt|messages|content|response|body)\s+(text|jsonb)/i);
  });

  it("is locked down: RLS on, admins read, nobody else has access", () => {
    expect(CODE).toMatch(/enable row level security/i);
    expect(CODE).toMatch(/for select to authenticated\s+using \(public\.is_admin\(\(select auth\.uid\(\)\)\)\)/i);
    expect(CODE).toMatch(/revoke all on public\.llm_usage from anon, authenticated/i);
    expect(CODE).not.toMatch(/for (insert|update|delete)/i);
  });
});
