import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  MAX_JSON_BODY_BYTES, MAX_MESSAGES, MAX_TOTAL_MESSAGE_CHARS,
  countRecentPlatformRequests, declaredBodyTooLarge, messagesTooLarge, readTextCapped,
} from "./limits.ts";

Deno.test("declaredBodyTooLarge compares the announced length with the ceiling", () => {
  assertEquals(declaredBodyTooLarge(new Headers({ "content-length": String(MAX_JSON_BODY_BYTES + 1) }), MAX_JSON_BODY_BYTES), true);
  assertEquals(declaredBodyTooLarge(new Headers({ "content-length": String(MAX_JSON_BODY_BYTES) }), MAX_JSON_BODY_BYTES), false);
  assertEquals(declaredBodyTooLarge(new Headers(), MAX_JSON_BODY_BYTES), false);
});

Deno.test("messagesTooLarge caps the number of messages and their total size", () => {
  assertEquals(messagesTooLarge([{ content: "hello" }]), false);
  assertEquals(messagesTooLarge(Array.from({ length: MAX_MESSAGES + 1 }, () => ({ content: "x" }))), true);
  assertEquals(messagesTooLarge([{ content: "x".repeat(MAX_TOTAL_MESSAGE_CHARS) }]), false);
  assertEquals(messagesTooLarge([{ content: "x".repeat(MAX_TOTAL_MESSAGE_CHARS) }, { content: "y" }]), true);
});

Deno.test("countRecentPlatformRequests counts non-Help, non-own requests in the last hour", async () => {
  let seen = "";
  const fetchImpl = ((url: string) => {
    seen = url;
    return Promise.resolve(new Response("[]", { status: 200, headers: { "content-range": "0-0/7" } }));
  }) as unknown as typeof fetch;
  const n = await countRecentPlatformRequests("user-1", { fetchImpl, supabaseUrl: "https://x.test", serviceRoleKey: "k", now: Date.UTC(2027, 0, 2, 12) });
  assertEquals(n, 7);
  assertEquals(seen.includes("user_id=eq.user-1"), true);
  assertEquals(seen.includes("key_source=neq.own"), true);
  assertEquals(seen.includes("feature=neq.help"), true);
  assertEquals(seen.includes(encodeURIComponent("2027-01-02T11:00:00.000Z")), true);
});

Deno.test("countRecentPlatformRequests returns null when it cannot read", async () => {
  const failing = (() => Promise.resolve(new Response("no", { status: 500 }))) as unknown as typeof fetch;
  assertEquals(await countRecentPlatformRequests("u", { fetchImpl: failing, supabaseUrl: "https://x.test", serviceRoleKey: "k" }), null);
  assertEquals(await countRecentPlatformRequests("u", { supabaseUrl: "", serviceRoleKey: "" }), null);
});

Deno.test("readTextCapped stops reading at the cap", async () => {
  const chunk = new TextEncoder().encode("a".repeat(1000));
  let pulls = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) { pulls++; controller.enqueue(chunk); },
  });
  const text = await readTextCapped(body, 2500);
  assertEquals(text.length, 2500);
  assertEquals(pulls <= 5, true);
  assertEquals(await readTextCapped(null, 10), "");
});
