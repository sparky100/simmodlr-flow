// Abuse limits for llm-proxy that do not depend on which warm instance a
// request lands on, plus size ceilings checked before anything is parsed.
//
// Pure helpers and one REST read; dependencies are passed in so they can be
// unit tested. Help is never limited here (Simon, 2026-12-27): callers only
// use these for non-Help requests.

// Valid bodies are far below these: Loop attaches a model to a question
// (up to 150,000 characters), Lens sends a page of text, and OpenAI's audio
// endpoint itself refuses files over 25 MB.
export const MAX_JSON_BODY_BYTES = 6 * 1024 * 1024;
export const MAX_AUDIO_BODY_BYTES = 26 * 1024 * 1024;
export const MAX_MESSAGES = 100;
export const MAX_TOTAL_MESSAGE_CHARS = 600_000;

// True when the request announces a body bigger than the ceiling. A client that
// lies about or omits its length is still bounded by the provider's own limits.
export function declaredBodyTooLarge(headers: Headers, maxBytes: number): boolean {
  const declared = Number(headers.get("content-length") || 0);
  return Number.isFinite(declared) && declared > maxBytes;
}

export function messagesTooLarge(messages: { content?: string }[]): boolean {
  if (messages.length > MAX_MESSAGES) return true;
  let total = 0;
  for (const m of messages) {
    total += (m.content || "").length;
    if (total > MAX_TOTAL_MESSAGE_CHARS) return true;
  }
  return false;
}

type Deps = { fetchImpl?: typeof fetch; supabaseUrl?: string; serviceRoleKey?: string; now?: number };

// How many platform-key, non-Help requests this person has made in the last
// hour, counted from llm_usage so it holds across instances. Returns null when
// it cannot be read; the caller then falls back to the in-memory counter alone.
export async function countRecentPlatformRequests(userId: string, deps: Deps = {}): Promise<number | null> {
  try {
    const url = deps.supabaseUrl ?? (globalThis as any).Deno?.env.get("SUPABASE_URL");
    const key = deps.serviceRoleKey ?? (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return null;
    const since = new Date((deps.now ?? Date.now()) - 60 * 60 * 1000).toISOString();
    const res = await (deps.fetchImpl ?? fetch)(
      `${String(url).replace(/\/$/, "")}/rest/v1/llm_usage?user_id=eq.${encodeURIComponent(userId)}` +
        `&key_source=neq.own&feature=neq.help&created_at=gte.${encodeURIComponent(since)}&select=id&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact" } },
    );
    if (!res.ok) return null;
    const total = /\/(\d+)$/.exec(res.headers.get("content-range") || "")?.[1];
    return total === undefined ? null : Number(total);
  } catch {
    return null;
  }
}

// Reads at most maxBytes of a response body, so a page that lies about (or
// omits) its length cannot be held fully in memory first.
export async function readTextCapped(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const room = maxBytes - size;
      chunks.push(value.length > room ? value.subarray(0, room) : value);
      size += Math.min(value.length, room);
    }
  } finally {
    try { await reader.cancel(); } catch { /* already closed */ }
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { all.set(c, offset); offset += c.length; }
  return new TextDecoder().decode(all);
}
