// supabase/functions/notify-feedback/handler.ts
// Request handling for notify-feedback, free of Deno APIs so the test suite can
// run it directly (tests/notify-feedback.test.js). index.ts wires it to Deno.serve.
//
// The function is called by the AFTER INSERT trigger on public.feedback
// (migration 20270102090000_feedback_notify_without_key.sql), which posts only
// { id }. There is no secret to check: the handler reads the feedback row itself
// with the service role key, and emails only rows that are a few minutes old
// and have not been announced before (public.feedback_notifications). A forged
// call can at most announce one real, just-submitted item once, and what goes in
// the email always comes from the database row, never from the caller.
//
// Required secret (Supabase dashboard → Edge Functions → Secrets):
//   RESEND_API_KEY — your Resend API key (https://resend.com)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Deploy with verify_jwt = false: the database trigger sends no JWT.

const RESEND_API_URL = "https://api.resend.com/emails";
const TO_EMAIL       = "support@simmodlr.app";
const FROM_EMAIL     = "noreply@simmodlr.app";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CATEGORY_LABELS: Record<string, string> = {
  bug:     "🐛 Bug Report",
  feature: "✨ Feature Request",
  question:"❓ Question",
  other:   "💬 Other",
};

// Sibling apps sharing this feedback table (see app_name column).
const APP_LABELS: Record<string, string> = {
  simmodlr: "simmodlr",
  lens:     "Lens",
  loop:     "Loop",
};

function appLabel(appName: string | null | undefined): string {
  if (!appName) return "Unknown app";
  return APP_LABELS[appName] ?? (appName.charAt(0).toUpperCase() + appName.slice(1));
}

function escapeHtml(str: string | null | undefined): string {
  if (!str) return "—";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildEmailHtml(record: Record<string, unknown>): string {
  const {
    id, category, message, user_id, account_email, reply_email,
    app_name, app_version, page_context, created_at,
  } = record as {
    id?: string; category?: string; message?: string; user_id?: string;
    account_email?: string; reply_email?: string; app_name?: string;
    app_version?: string; page_context?: string; created_at?: string;
  };

  const categoryLabel = CATEGORY_LABELS[category ?? ""] ?? escapeHtml(category);
  const ts = created_at
    ? new Date(created_at).toUTCString()
    : new Date().toUTCString();

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>New feedback</title></head>
<body style="font-family:system-ui,sans-serif;font-size:13px;color:#1a1a1a;background:#fff;padding:24px">
  <h2 style="margin:0 0 16px;font-size:16px;color:#4f46e5">New feedback — ${escapeHtml(appLabel(app_name))}</h2>
  <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:560px">
    <tr style="background:#f5f5f5">
      <th align="left" width="140" style="border:1px solid #ddd;font-weight:600">App</th>
      <td style="border:1px solid #ddd"><strong>${escapeHtml(appLabel(app_name))}</strong></td>
    </tr>
    <tr>
      <th align="left" style="border:1px solid #ddd;font-weight:600">Category</th>
      <td style="border:1px solid #ddd">${categoryLabel}</td>
    </tr>
    <tr style="background:#f5f5f5">
      <th align="left" style="border:1px solid #ddd;font-weight:600">Submitted</th>
      <td style="border:1px solid #ddd">${escapeHtml(ts)}</td>
    </tr>
    <tr>
      <th align="left" style="border:1px solid #ddd;font-weight:600">User ID</th>
      <td style="border:1px solid #ddd;font-size:11px;color:#555">${escapeHtml(user_id) === "—" ? "(anonymous)" : escapeHtml(user_id)}</td>
    </tr>
    <tr style="background:#f5f5f5">
      <th align="left" style="border:1px solid #ddd;font-weight:600">Account email</th>
      <td style="border:1px solid #ddd">${escapeHtml(account_email)}</td>
    </tr>
    <tr>
      <th align="left" style="border:1px solid #ddd;font-weight:600">Reply email</th>
      <td style="border:1px solid #ddd">${escapeHtml(reply_email)}</td>
    </tr>
    <tr style="background:#f5f5f5">
      <th align="left" style="border:1px solid #ddd;font-weight:600">App version</th>
      <td style="border:1px solid #ddd">${escapeHtml(app_version)}</td>
    </tr>
    <tr>
      <th align="left" style="border:1px solid #ddd;font-weight:600">Page</th>
      <td style="border:1px solid #ddd">${escapeHtml(page_context)}</td>
    </tr>
    <tr style="background:#f5f5f5">
      <th align="left" style="border:1px solid #ddd;font-weight:600;vertical-align:top">Message</th>
      <td style="border:1px solid #ddd;white-space:pre-wrap;line-height:1.5">${escapeHtml(message as string)}</td>
    </tr>
    <tr>
      <th align="left" style="border:1px solid #ddd;font-weight:600">Row ID</th>
      <td style="border:1px solid #ddd;font-size:11px;color:#555">${escapeHtml(id)}</td>
    </tr>
  </table>
  <p style="margin-top:16px;font-size:11px;color:#888">
    Triage this submission in <strong>Admin Panel → Feedback</strong> tab.
  </p>
</body>
</html>`;
}

export const RECENT_FEEDBACK_MS = 10 * 60 * 1000;

type Deps = { env: (key: string) => string | undefined; fetch: typeof fetch; now?: () => number };

export function createHandler(deps: Deps) {
  const now = deps.now ?? (() => Date.now());
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: CORS_HEADERS });
    if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

    const supabaseUrl = deps.env("SUPABASE_URL");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = deps.env("RESEND_API_KEY");
    if (!supabaseUrl || !serviceKey) {
      console.error("[notify-feedback] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing");
      return json({ ok: false, error: "not_configured" }, 500);
    }
    if (!resendKey) {
      // Return 200 so the trigger does not retry endlessly; add the secret in the dashboard.
      console.error("[notify-feedback] RESEND_API_KEY is not set — notification skipped");
      return json({ ok: true, skipped: "no_api_key" });
    }

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }

    // { id } from the trigger; the older Database Webhook shape { record: { id } } also works.
    const rec = (body?.record && typeof body.record === "object" ? body.record : null) as Record<string, unknown> | null;
    const id = typeof body?.id === "string" ? body.id : typeof rec?.id === "string" ? rec.id : null;
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return json({ ok: true, skipped: "no_feedback_id" });
    }

    const admin = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    const rest = (path: string, init: RequestInit = {}) =>
      deps.fetch(`${supabaseUrl}${path}`, { ...init, headers: { ...admin, "Content-Type": "application/json", ...(init.headers || {}) } });

    const rowRes = await rest(`/rest/v1/feedback?id=eq.${encodeURIComponent(id)}&select=*`);
    const rows = rowRes.ok ? await rowRes.json() : [];
    const record = Array.isArray(rows) ? rows[0] as Record<string, unknown> | undefined : undefined;
    if (!record) return json({ ok: true, skipped: "unknown_feedback" });

    const created = Date.parse(String(record.created_at ?? ""));
    if (!Number.isFinite(created) || now() - created > RECENT_FEEDBACK_MS || created - now() > 60_000) {
      return json({ ok: true, skipped: "not_recent" });
    }

    // Claim the announcement; a second call for the same item gets no row back.
    const claim = await rest("/rest/v1/feedback_notifications?on_conflict=feedback_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ feedback_id: id }),
    });
    const claimed = claim.ok ? await claim.json() : [];
    if (!Array.isArray(claimed) || claimed.length === 0) return json({ ok: true, skipped: "already_notified" });

    const { category, app_name } = record as { category?: string; app_name?: string };
    const subject = `[${appLabel(app_name)} Feedback] ${CATEGORY_LABELS[category ?? ""] ?? category ?? "new submission"}`;
    const emailRes = await deps.fetch(RESEND_API_URL, {
      method: "POST",
      headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_EMAIL, to: [TO_EMAIL], subject, html: buildEmailHtml(record) }),
    });

    if (!emailRes.ok) {
      console.error(`[notify-feedback] Resend API error ${emailRes.status}:`, await emailRes.text().catch(() => ""));
      // Let a retry try again rather than leaving the item unannounced.
      await rest(`/rest/v1/feedback_notifications?feedback_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return json({ ok: false, error: "email_send_failed" }, 502);
    }
    console.log("[notify-feedback] Email sent for record:", id);
    return json({ ok: true, sent: true });
  };
}
