// A user's own AI key ("bring your own key") for llm-proxy.
//
// The key is stored in Supabase Vault through service-role-only functions
// (migration 20261227120000_user_llm_keys.sql). It is never returned to the
// browser and never logged. This file holds the pure rules and the thin calls
// to the database and to Anthropic, so each can be tested without a network.

export const KEY_PROVIDER = "anthropic";
// Anthropic keys look like sk-ant-api03-... Anything else is refused before a call is made.
const KEY_SHAPE = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;

export type KeyCheck = { ok: true; key: string } | { ok: false; message: string };

export function checkKeyShape(raw: unknown): KeyCheck {
  const key = typeof raw === "string" ? raw.trim() : "";
  if (!key) return { ok: false, message: "Paste your Anthropic key." };
  if (!KEY_SHAPE.test(key)) {
    return { ok: false, message: "That doesn't look like an Anthropic key. It should start with sk-ant-." };
  }
  return { ok: true, key };
}

type Deps = { fetchImpl?: typeof fetch; supabaseUrl?: string; serviceRoleKey?: string };

function restBase(deps: Deps) {
  const url = deps.supabaseUrl ?? (globalThis as any).Deno?.env.get("SUPABASE_URL");
  const key = deps.serviceRoleKey ?? (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { base: String(url).replace(/\/$/, ""), key: String(key) };
}

// Asks Anthropic to list models: free, and it rejects a key that doesn't work.
// Returns "ok", "rejected" (the key is wrong or revoked) or "unavailable"
// (Anthropic couldn't be reached, so we can't tell).
export async function validateAnthropicKey(key: string, deps: Deps = {}): Promise<"ok" | "rejected" | "unavailable"> {
  try {
    const res = await (deps.fetchImpl ?? fetch)("https://api.anthropic.com/v1/models?limit=1", {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
    });
    if (res.ok) return "ok";
    if (res.status === 401 || res.status === 403) return "rejected";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

async function rpc(name: string, args: Record<string, unknown>, deps: Deps): Promise<{ ok: boolean; body: unknown }> {
  const cfg = restBase(deps);
  if (!cfg) return { ok: false, body: null };
  try {
    const res = await (deps.fetchImpl ?? fetch)(`${cfg.base}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const text = await res.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return { ok: res.ok, body };
  } catch {
    return { ok: false, body: null };
  }
}

export async function saveUserKey(userId: string, key: string, deps: Deps = {}): Promise<boolean> {
  return (await rpc("save_user_llm_key", { p_user: userId, p_provider: KEY_PROVIDER, p_key: key }, deps)).ok;
}

export async function removeUserKey(userId: string, deps: Deps = {}): Promise<boolean> {
  return (await rpc("remove_user_llm_key", { p_user: userId }, deps)).ok;
}

// The user's key, or null when none is set (or it can't be read).
export async function getUserKey(userId: string, deps: Deps = {}): Promise<string | null> {
  const { ok, body } = await rpc("get_user_llm_key", { p_user: userId }, deps);
  return ok && typeof body === "string" && body ? body : null;
}

// The config for a request that runs on the user's own Anthropic key. When the
// platform is set up for another provider, its model name means nothing to
// Anthropic, so a current Claude model is used instead.
export const OWN_KEY_FALLBACK_MODEL = "claude-sonnet-5-5";

export function ownKeyConfig<T extends { provider: string; model: string; apiKey: string }>(config: T, key: string): T {
  return {
    ...config,
    provider: KEY_PROVIDER,
    apiKey: key,
    model: config.provider === KEY_PROVIDER ? config.model : OWN_KEY_FALLBACK_MODEL,
  };
}
