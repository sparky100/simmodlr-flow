// The one AI access policy for Flow, Loop and Lens (migration
// 20261227140000_ai_access_policy.sql). Help never reaches this: it is free and
// not counted. Everything else is decided here, from the global setting, a
// per-person override, whether the person has saved their own key, and how much
// of a free taster they have used.
//
// `decide` is pure so every rule is unit-tested. `checkAccess` loads the inputs
// and FAILS OPEN: if the settings can't be read, requests are treated as "free"
// (today's behaviour, with the hourly limit) rather than shutting everyone out.

export type PolicyMode = "free" | "taster" | "key_required";
export type OverrideMode = "free" | "key_required" | "blocked";
export type GlobalPolicy = { mode: PolicyMode; tasterRequests: number; tasterDays: number; enforceFrom: string | null };
export type Override = { mode: OverrideMode | null; extraRequests: number; extraDays: number } | null;
export type Usage = { used: number; firstAt: string | null };

export const DEFAULT_POLICY: GlobalPolicy = { mode: "free", tasterRequests: 15, tasterDays: 30, enforceFrom: null };

export type PolicyStatus = {
  mode: PolicyMode | "blocked";
  hasKey: boolean;
  used: number;
  limit: number | null;     // taster only
  daysLeft: number | null;  // taster only, once it has started
  startsOn: string | null;  // set while the notice period is running
};
export type Decision = { allowed: boolean; code: "ok" | "key_required" | "taster_over" | "blocked"; message?: string; status: PolicyStatus };

export const MESSAGES = {
  key_required: "Add your own Anthropic key in Settings to use this AI feature. Help is always free.",
  taster_over: "Your free AI trial is finished. Add your own Anthropic key in Settings to keep going. Help is always free.",
  blocked: "AI features are switched off for your account. Help is still free. Please contact your administrator.",
};

const MODES: PolicyMode[] = ["free", "taster", "key_required"];
const int = (v: unknown, min: number, max: number, dflt: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt;

// Keeps only valid values; anything else falls back to the default.
export function cleanPolicy(raw: unknown): GlobalPolicy {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const enforce = typeof r.enforceFrom === "string" && !Number.isNaN(Date.parse(r.enforceFrom)) ? r.enforceFrom : null;
  return {
    mode: MODES.includes(r.mode as PolicyMode) ? r.mode as PolicyMode : DEFAULT_POLICY.mode,
    tasterRequests: int(r.tasterRequests, 0, 100000, DEFAULT_POLICY.tasterRequests),
    tasterDays: int(r.tasterDays, 0, 3650, DEFAULT_POLICY.tasterDays),
    enforceFrom: enforce,
  };
}

export function cleanOverride(raw: unknown): Override {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    mode: r.mode === "free" || r.mode === "key_required" || r.mode === "blocked" ? r.mode : null,
    extraRequests: int(r.extra_requests, 0, 10000, 0),
    extraDays: int(r.extra_days, 0, 3650, 0),
  };
}

const DAY = 86_400_000;

export function decide(input: { policy: GlobalPolicy; override: Override; usage: Usage; hasKey: boolean; now?: number }): Decision {
  const { policy, override, usage, hasKey } = input;
  const now = input.now ?? Date.now();
  const base = { hasKey, used: usage.used, limit: null as number | null, daysLeft: null as number | null, startsOn: null as string | null };
  const deny = (code: "key_required" | "taster_over" | "blocked", status: PolicyStatus): Decision =>
    ({ allowed: false, code, message: MESSAGES[code], status });
  const ok = (status: PolicyStatus): Decision => ({ allowed: true, code: "ok", status });

  if (override?.mode === "blocked") return deny("blocked", { ...base, mode: "blocked" });

  // A person's own setting applies at once; the global one waits out its notice period.
  const personal = override?.mode === "free" || override?.mode === "key_required" ? override.mode : null;
  const startsAt = policy.enforceFrom ? Date.parse(policy.enforceFrom) : null;
  const waiting = !personal && startsAt !== null && now < startsAt;
  const mode: PolicyMode = personal ?? policy.mode;
  const notice = waiting && mode !== "free" ? policy.enforceFrom : null;

  if (mode === "free" || waiting) return ok({ ...base, mode: waiting ? mode : "free", startsOn: notice });
  if (hasKey) return ok({ ...base, mode });
  if (mode === "key_required") return deny("key_required", { ...base, mode });

  // Taster
  const limit = policy.tasterRequests + (override?.extraRequests ?? 0);
  const days = policy.tasterDays + (override?.extraDays ?? 0);
  const endsAt = usage.firstAt ? Date.parse(usage.firstAt) + days * DAY : null;
  const daysLeft = endsAt === null ? days : Math.max(0, Math.ceil((endsAt - now) / DAY));
  const status: PolicyStatus = { ...base, mode, limit, daysLeft };
  if (usage.used >= limit || (endsAt !== null && now >= endsAt)) return deny("taster_over", status);
  return ok(status);
}

// ── Loading the inputs (service role) ──────────────────────────────────────
type Deps = { fetchImpl?: typeof fetch; supabaseUrl?: string; serviceRoleKey?: string; now?: number };

function rest(deps: Deps) {
  const url = deps.supabaseUrl ?? (globalThis as any).Deno?.env.get("SUPABASE_URL");
  const key = deps.serviceRoleKey ?? (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { base: String(url).replace(/\/$/, ""), headers: { apikey: String(key), Authorization: `Bearer ${key}` } };
}

async function getJson(path: string, deps: Deps, extra: Record<string, string> = {}): Promise<{ body: any; res: Response } | null> {
  const cfg = rest(deps);
  if (!cfg) return null;
  const res = await (deps.fetchImpl ?? fetch)(`${cfg.base}/rest/v1/${path}`, { headers: { ...cfg.headers, ...extra } });
  if (!res.ok) return null;
  return { body: await res.json(), res };
}

export async function loadPolicy(deps: Deps = {}): Promise<GlobalPolicy | null> {
  const r = await getJson("platform_config?key=eq.ai_policy&select=value", deps);
  if (!r) return null; // could not read: caller fails open
  return r.body.length ? cleanPolicy(r.body[0].value) : DEFAULT_POLICY;
}

export async function loadOverride(userId: string, deps: Deps = {}): Promise<Override | "error"> {
  const r = await getJson(`user_ai_overrides?user_id=eq.${encodeURIComponent(userId)}&select=mode,extra_requests,extra_days`, deps);
  if (!r) return "error";
  return r.body.length ? cleanOverride(r.body[0]) : null;
}

// Requests that did not run on the person's own key and were not Help.
export async function loadUsage(userId: string, deps: Deps = {}): Promise<Usage | null> {
  const r = await getJson(
    `llm_usage?user_id=eq.${encodeURIComponent(userId)}&key_source=neq.own&feature=neq.help&select=created_at&order=created_at.asc&limit=1`,
    deps, { Prefer: "count=exact" });
  if (!r) return null;
  const total = Number(/\/(\d+)$/.exec(r.res.headers.get("content-range") || "")?.[1] ?? r.body.length);
  return { used: total, firstAt: r.body[0]?.created_at ?? null };
}

const FREE_STATUS = (hasKey: boolean): PolicyStatus => ({ mode: "free", hasKey, used: 0, limit: null, daysLeft: null, startsOn: null });

export async function checkAccess(userId: string, hasKey: boolean, deps: Deps = {}): Promise<Decision> {
  try {
    const [policy, override] = await Promise.all([loadPolicy(deps), loadOverride(userId, deps)]);
    if (!policy || override === "error") return { allowed: true, code: "ok", status: FREE_STATUS(hasKey) };
    const needsUsage = !hasKey && override?.mode !== "blocked" && (override?.mode ?? policy.mode) === "taster";
    const usage = needsUsage ? await loadUsage(userId, deps) : { used: 0, firstAt: null };
    if (!usage) return { allowed: true, code: "ok", status: FREE_STATUS(hasKey) };
    return decide({ policy, override, usage, hasKey, now: deps.now });
  } catch (e) {
    console.error("[llm-proxy] ai policy check failed, allowing", e);
    return { allowed: true, code: "ok", status: FREE_STATUS(hasKey) };
  }
}
