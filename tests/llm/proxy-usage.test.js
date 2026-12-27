import { describe, expect, it, vi } from "vitest";
import {
  buildUsageRow, cleanLabel, createSseUsageCollector, recordUsage, resolveApp, usageFromPayload,
} from "../../supabase/functions/llm-proxy/usage.ts";

// index.ts imports npm: specifiers that only Deno resolves, so the routing
// helpers are checked against their source text here and run for real by the
// Deno tests in supabase/functions/llm-proxy/index.test.ts.
import { readFileSync } from "node:fs";
const proxy = readFileSync("supabase/functions/llm-proxy/index.ts", "utf8");

describe("usage metering", () => {
  it("reads usage from a non-streamed Anthropic response", () => {
    expect(usageFromPayload({ usage: { input_tokens: 1200, output_tokens: 80, cache_read_input_tokens: 5, cache_creation_input_tokens: 7 } }))
      .toEqual({ inputTokens: 1200, outputTokens: 80, cacheReadTokens: 5, cacheWriteTokens: 7 });
    expect(usageFromPayload({ content: [] })).toBeNull();
  });

  it("reads usage from a streamed response, even split mid-line", () => {
    const c = createSseUsageCollector();
    const sse = [
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":900,"output_tokens":1,"cache_read_input_tokens":300}}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"text":"hi"}}\n\n',
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":42}}\n\n',
    ].join("");
    const enc = new TextEncoder().encode(sse);
    c.push(enc.slice(0, 77));
    c.push(enc.slice(77));
    expect(c.result()).toEqual({ inputTokens: 900, outputTokens: 42, cacheReadTokens: 300, cacheWriteTokens: 0 });
  });

  it("reports nothing for a stream with no usage", () => {
    const c = createSseUsageCollector();
    c.push('data: {"delta":{"text":"x"}}\n');
    expect(c.result()).toBeNull();
  });

  it("names the app from the request, else Lens by its model field, else unknown", () => {
    expect(resolveApp({ app: "Loop" })).toBe("loop");
    expect(resolveApp({ app: "flow" })).toBe("flow");
    expect(resolveApp({ model: "claude-sonnet-4-6" })).toBe("lens");
    expect(resolveApp({ app: "evil app!" })).toBe("unknown");
    expect(resolveApp({})).toBe("unknown");
  });

  it("builds a row with counts only, falling back to the kind when no feature is sent", () => {
    const usage = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 };
    const row = buildUsageRow({ userId: "u1", feature: "help", body: { app: "lens", messages: [{ content: "secret" }] }, kind: "narrative", model: "m", maxTokens: 800, streamed: true, usage });
    expect(row).toMatchObject({ user_id: "u1", app: "lens", feature: "help", kind: "narrative", model: "m", input_tokens: 1, output_tokens: 2, cache_read_tokens: 3, cache_write_tokens: 4 });
    expect(JSON.stringify(row)).not.toContain("secret");
    expect(buildUsageRow({ userId: "u", body: { app: "flow" }, kind: "query", model: "m", maxTokens: null, streamed: false, usage }).feature).toBe("query");
    expect(cleanLabel("Has Space")).toBeNull();
  });

  it("recordUsage posts with the service role and never throws", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    expect(await recordUsage({ app: "lens" }, { fetchImpl, supabaseUrl: "https://x.supabase.co/", serviceRoleKey: "k" })).toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://x.supabase.co/rest/v1/llm_usage");
    expect(await recordUsage({}, { fetchImpl: () => { throw new Error("down"); }, supabaseUrl: "u", serviceRoleKey: "k" })).toBe(false);
    expect(await recordUsage({}, { supabaseUrl: "", serviceRoleKey: "" })).toBe(false);
  });
});

describe("metering wiring (source checks)", () => {
  it("meters without changing the reply: the stream is teed and failures are swallowed", () => {
    expect(proxy).toMatch(/upstream\.body\.tee\(\)/);
    expect(proxy).toMatch(/normaliseProviderStream\(toCaller\)/);
    expect(proxy).toMatch(/metering never affects the reply/);
  });

  it("uses the feature the request carries, as PR 681 routes models by it", () => {
    expect(proxy).toMatch(/feature: proxyRequest\.feature/);
  });
});
