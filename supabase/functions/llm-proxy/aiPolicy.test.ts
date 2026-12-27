import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { checkAccess, cleanOverride, cleanPolicy, decide, DEFAULT_POLICY, loadUsage, MESSAGES, type GlobalPolicy } from "./aiPolicy.ts";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString();
const taster: GlobalPolicy = { mode: "taster", tasterRequests: 15, tasterDays: 30, enforceFrom: null };
const none = { used: 0, firstAt: null };
const run = (o: Partial<Parameters<typeof decide>[0]>) =>
  decide({ policy: taster, override: null, usage: none, hasKey: false, now: NOW, ...o });

Deno.test("default policy is free for everyone, so nothing changes until an admin chooses", () => {
  assertEquals(run({ policy: DEFAULT_POLICY, usage: { used: 999, firstAt: day(-400) } }).allowed, true);
  assertEquals(cleanPolicy(undefined), DEFAULT_POLICY);
});

Deno.test("taster: allowed until 15 requests, then asks for a key", () => {
  assertEquals(run({ usage: { used: 14, firstAt: day(-1) } }).allowed, true);
  const d = run({ usage: { used: 15, firstAt: day(-1) } });
  assertEquals([d.allowed, d.code, d.message], [false, "taster_over", MESSAGES.taster_over]);
});

Deno.test("taster: ends after 30 days even with requests left, and counts days left", () => {
  assertEquals(run({ usage: { used: 2, firstAt: day(-29) } }).status.daysLeft, 1);
  assertEquals(run({ usage: { used: 2, firstAt: day(-30) } }).code, "taster_over");
  assertEquals(run({}).status.daysLeft, 30); // not started yet
});

Deno.test("an own key always gets through a taster or key-required policy", () => {
  assertEquals(run({ hasKey: true, usage: { used: 99, firstAt: day(-99) } }).allowed, true);
  assertEquals(run({ hasKey: true, policy: { ...taster, mode: "key_required" } }).allowed, true);
});

Deno.test("key_required refuses without a key", () => {
  const d = run({ policy: { ...taster, mode: "key_required" } });
  assertEquals([d.allowed, d.code], [false, "key_required"]);
});

Deno.test("notice period: global taster/key_required wait for enforceFrom, and say when", () => {
  const policy = { ...taster, enforceFrom: day(14) };
  const d = run({ policy, usage: { used: 99, firstAt: day(-99) } });
  assertEquals([d.allowed, d.status.startsOn], [true, day(14)]);
  assertEquals(run({ policy: { ...policy, enforceFrom: day(-1) }, usage: { used: 99, firstAt: day(-99) } }).allowed, false);
});

Deno.test("per-person override: follow default, free, key required, blocked, extended taster", () => {
  const over = (o: object) => cleanOverride({ mode: null, extra_requests: 0, extra_days: 0, ...o });
  const spent = { used: 15, firstAt: day(-5) };
  assertEquals(run({ override: over({ mode: "free" }), usage: spent }).allowed, true);
  assertEquals(run({ override: over({ extra_requests: 10 }), usage: spent }).allowed, true);
  assertEquals(run({ override: over({ extra_requests: 10 }), usage: { used: 25, firstAt: day(-5) } }).allowed, false);
  assertEquals(run({ override: over({ extra_days: 10 }), usage: { used: 1, firstAt: day(-35) } }).allowed, true);
  assertEquals(run({ policy: DEFAULT_POLICY, override: over({ mode: "key_required" }) }).code, "key_required");
  // a personal setting is not held back by the global notice period
  assertEquals(run({ policy: { ...taster, enforceFrom: day(14) }, override: over({ mode: "key_required" }) }).allowed, false);
});

Deno.test("blocked refuses everything, even with the person's own key", () => {
  const d = run({ override: cleanOverride({ mode: "blocked" }), hasKey: true, policy: DEFAULT_POLICY });
  assertEquals([d.allowed, d.code, d.status.mode], [false, "blocked", "blocked"]);
});

Deno.test("cleanPolicy ignores junk and clamps numbers", () => {
  const p = cleanPolicy({ mode: "nope", tasterRequests: -4, tasterDays: 1e9, enforceFrom: "not a date" });
  assertEquals(p, { mode: "free", tasterRequests: 0, tasterDays: 3650, enforceFrom: null });
});

function stubFetch(routes: Record<string, { body: unknown; range?: string; ok?: boolean }>) {
  return ((input: string) => {
    const hit = Object.entries(routes).find(([k]) => input.includes(k));
    if (!hit) return Promise.resolve(new Response("[]", { status: 200 }));
    const { body, range, ok = true } = hit[1];
    return Promise.resolve(new Response(JSON.stringify(body), { status: ok ? 200 : 500, headers: range ? { "content-range": range } : {} }));
  }) as unknown as typeof fetch;
}
const deps = (routes: Record<string, { body: unknown; range?: string; ok?: boolean }>) =>
  ({ fetchImpl: stubFetch(routes), supabaseUrl: "https://x.test", serviceRoleKey: "k", now: NOW });

Deno.test("loadUsage counts platform, non-help requests from the Content-Range total", async () => {
  const u = await loadUsage("u1", deps({ "llm_usage?": { body: [{ created_at: day(-3) }], range: "0-0/9" } }));
  assertEquals(u, { used: 9, firstAt: day(-3) });
});

Deno.test("checkAccess reads the policy, the person's override and their usage", async () => {
  const routes = {
    "platform_config": { body: [{ value: taster }] },
    "user_ai_overrides": { body: [] },
    "llm_usage?": { body: [{ created_at: day(-3) }], range: "0-0/15" },
  };
  assertEquals((await checkAccess("u1", false, deps(routes))).code, "taster_over");
  assertEquals((await checkAccess("u1", true, deps(routes))).allowed, true);
});

Deno.test("checkAccess fails open when the settings can't be read", async () => {
  const d = await checkAccess("u1", false, deps({ "platform_config": { body: [], ok: false } }));
  assertEquals([d.allowed, d.status.mode], [true, "free"]);
});
