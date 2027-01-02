import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { isSuspendedUser } from "./suspended.ts";

const deps = (fetchImpl: typeof fetch) => ({ fetchImpl, supabaseUrl: "https://x.supabase.co", serviceRoleKey: "k" });
const reply = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));

Deno.test("a suspended profile is reported as suspended", async () => {
  assertEquals(await isSuspendedUser("u1", deps(reply([{ suspended: true }]) as typeof fetch)), true);
});
Deno.test("a normal profile, or none, is not suspended", async () => {
  assertEquals(await isSuspendedUser("u1", deps(reply([{ suspended: false }]) as typeof fetch)), false);
  assertEquals(await isSuspendedUser("u1", deps(reply([]) as typeof fetch)), false);
});
Deno.test("a failed lookup fails open", async () => {
  assertEquals(await isSuspendedUser("u1", deps(reply({}, 500) as typeof fetch)), false);
  assertEquals(await isSuspendedUser("u1", deps((() => Promise.reject(new Error("down"))) as typeof fetch)), false);
});
Deno.test("the lookup is keyed on the user id", async () => {
  let seen = "";
  await isSuspendedUser("u-1", deps(((u: string) => { seen = u; return Promise.resolve(new Response("[]")); }) as unknown as typeof fetch));
  assertEquals(seen.includes("id=eq.u-1"), true);
});
