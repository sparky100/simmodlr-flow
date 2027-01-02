// Suspended accounts get no AI access, including Help. The service key this
// function uses bypasses row-level security, so the check lives here too.
// Fails open when the lookup itself fails (an outage must not lock everyone
// out); the database policies on Flow's tables are the backstop.
type Deps = { fetchImpl?: typeof fetch; supabaseUrl?: string; serviceRoleKey?: string };

export async function isSuspendedUser(userId: string, deps: Deps = {}): Promise<boolean> {
  const url = deps.supabaseUrl ?? (globalThis as any).Deno?.env.get("SUPABASE_URL");
  const key = deps.serviceRoleKey ?? (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return false;
  try {
    const res = await (deps.fetchImpl ?? fetch)(
      `${String(url).replace(/\/$/, "")}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=suspended`,
      { headers: { apikey: String(key), Authorization: `Bearer ${key}` } });
    if (!res.ok) return false;
    const rows = await res.json();
    return rows?.[0]?.suspended === true;
  } catch (e) {
    console.error("[llm-proxy] suspended check failed, allowing", e);
    return false;
  }
}

export function suspendedResponse(headers: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: { message: "This account is suspended." } }), {
    status: 403,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
