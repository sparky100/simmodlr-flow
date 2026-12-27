// Usage metering for llm-proxy: how many tokens each app and feature spends.
//
// Records counts only: never the prompt, the reply or any user text. A row is
// one provider call. Recording is best effort and must never change what a
// caller gets back, so every function here swallows its own failures.
//
// Pure helpers (no Deno globals) so they can be unit tested; the one network
// call, recordUsage, takes its dependencies as arguments.

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type UsageRow = {
  user_id: string;
  app: string;
  feature: string;
  kind: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  max_tokens: number | null;
  streamed: boolean;
  key_source: "platform" | "own";
};

const KNOWN_APPS = new Set(["lens", "flow", "loop"]);

// A short, safe label (lowercase letters, digits, . _ -) or null.
export function cleanLabel(value: unknown, max = 48): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  return v && v.length <= max && /^[a-z0-9._-]+$/.test(v) ? v : null;
}

// The calling app. Clients send `app`; an old client that doesn't is told
// apart by the one field only Lens sends (`model`), else "unknown".
export function resolveApp(body: Record<string, unknown>): string {
  const sent = cleanLabel(body.app, 20);
  if (sent && KNOWN_APPS.has(sent)) return sent;
  if (typeof body.model === "string" && body.model) return "lens";
  return "unknown";
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);

function readUsage(u: Record<string, unknown> | undefined | null): Partial<TokenUsage> {
  if (!u || typeof u !== "object") return {};
  const out: Partial<TokenUsage> = {};
  if ("input_tokens" in u || "prompt_tokens" in u) out.inputTokens = num(u.input_tokens ?? u.prompt_tokens);
  if ("output_tokens" in u || "completion_tokens" in u) out.outputTokens = num(u.output_tokens ?? u.completion_tokens);
  if ("cache_read_input_tokens" in u) out.cacheReadTokens = num(u.cache_read_input_tokens);
  if ("cache_creation_input_tokens" in u) out.cacheWriteTokens = num(u.cache_creation_input_tokens);
  return out;
}

const empty = (): TokenUsage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

// Usage from a complete (non-streamed) provider JSON response.
export function usageFromPayload(payload: unknown): TokenUsage | null {
  if (!payload || typeof payload !== "object") return null;
  const found = readUsage((payload as Record<string, any>).usage);
  return Object.keys(found).length ? { ...empty(), ...found } : null;
}

// Reads usage out of a provider SSE stream as it passes by. Anthropic sends
// input and cache counts in `message_start` and the running output count in
// `message_delta`, so later values overwrite earlier ones.
export function createSseUsageCollector() {
  const decoder = new TextDecoder();
  const total = empty();
  let seen = false;
  let buffer = "";
  const handleLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    try {
      const evt = JSON.parse(data);
      const found = { ...readUsage(evt?.message?.usage), ...readUsage(evt?.usage) };
      if (Object.keys(found).length) {
        Object.assign(total, found);
        seen = true;
      }
    } catch { /* not JSON: ignore */ }
  };
  return {
    push(chunk: Uint8Array | string) {
      buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) handleLine(line.trimEnd());
    },
    result(): TokenUsage | null {
      if (buffer) handleLine(buffer.trimEnd());
      buffer = "";
      return seen ? { ...total } : null;
    },
  };
}

export function buildUsageRow(args: {
  userId: string;
  body: Record<string, unknown>;
  kind: string;
  feature?: string;
  model: string;
  maxTokens: number | null;
  streamed: boolean;
  usage: TokenUsage;
  ownKey?: boolean;
}): UsageRow {
  return {
    user_id: args.userId,
    app: resolveApp(args.body),
    feature: cleanLabel(args.feature) ?? args.kind,
    kind: args.kind,
    model: args.model,
    input_tokens: args.usage.inputTokens,
    output_tokens: args.usage.outputTokens,
    cache_read_tokens: args.usage.cacheReadTokens,
    cache_write_tokens: args.usage.cacheWriteTokens,
    max_tokens: args.maxTokens,
    streamed: args.streamed,
    key_source: args.ownKey ? "own" : "platform",
  };
}

export type RecordUsageDeps = { fetchImpl?: typeof fetch; supabaseUrl?: string; serviceRoleKey?: string };

// Inserts one row with the service role. Returns whether it was stored.
export async function recordUsage(row: UsageRow, deps: RecordUsageDeps = {}): Promise<boolean> {
  try {
    const supabaseUrl = deps.supabaseUrl ?? (globalThis as any).Deno?.env.get("SUPABASE_URL");
    const key = deps.serviceRoleKey ?? (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !key) return false;
    const res = await (deps.fetchImpl ?? fetch)(`${String(supabaseUrl).replace(/\/$/, "")}/rest/v1/llm_usage`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
    return res.ok;
  } catch {
    return false;
  }
}
