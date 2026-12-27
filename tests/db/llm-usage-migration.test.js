// The shape and access rules of 20261227090000_llm_usage.sql, asserted against
// its source. The edge function writes with the service role; only admins read.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildUsageRow } from "../../supabase/functions/llm-proxy/usage.ts";

const SQL = readFileSync(new URL("../../supabase/migrations/20261227090000_llm_usage.sql", import.meta.url), "utf8");
const KEY_SQL = readFileSync(new URL("../../supabase/migrations/20261227130000_llm_usage_key_source.sql", import.meta.url), "utf8");
const CODE = (SQL + KEY_SQL).replace(/--.*$/gm, "");

describe("llm_usage table", () => {
  it("has a column for every field the edge function writes (round trip)", () => {
    const row = buildUsageRow({
      userId: "u", ownKey: true, feature: "help", body: { app: "lens" }, kind: "narrative", model: "m", maxTokens: 800, streamed: true,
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

describe("llm_usage key_source and report", () => {
  const KEY = KEY_SQL.replace(/--.*$/gm, "");
  it("records whose key paid; requests since saved keys went live stay unknown", () => {
    expect(KEY).toMatch(/add column if not exists key_source text not null default 'unknown'/i);
    expect(KEY).toMatch(/check \(key_source in \('platform', 'own', 'unknown'\)\)/i);
    expect(KEY).toMatch(/set key_source = 'platform'\s+where key_source = 'unknown' and created_at < timestamptz '2026-12-27 12:15:30\+00'/i);
    expect(buildUsageRow({ userId: "u", body: {}, kind: "k", model: "m", maxTokens: 1, streamed: false, ownKey: true,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 } }).key_source).toBe("own");
    expect(buildUsageRow({ userId: "u", body: {}, kind: "k", model: "m", maxTokens: 1, streamed: false,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 } }).key_source).toBe("platform");
  });
  it("the report reads through row-level security and is not callable by anon", () => {
    expect(KEY).toMatch(/security invoker set search_path = public/i);
    expect(KEY).toMatch(/revoke execute on function public\.get_llm_usage_report\(integer\) from public, anon/i);
  });
});
