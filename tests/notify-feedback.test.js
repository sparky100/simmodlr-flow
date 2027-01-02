/**
 * tests/notify-feedback.test.js
 * The notify-feedback Edge Function's request handling
 * (supabase/functions/notify-feedback/handler.ts), run against a fake Supabase
 * and Resend, plus the security properties of the migration that wires it up.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createHandler, RECENT_FEEDBACK_MS } from '../supabase/functions/notify-feedback/handler.ts';

const NOW = Date.parse('2027-01-02T09:00:00Z');
const ID = '3b4e6ead-e7b9-437e-a7b0-9429d5b16690';
const URL_ = 'https://proj.supabase.co';

function setup({ rows = {}, resendOk = true, env = {} } = {}) {
  const notified = new Set();
  const emails = [];
  const res = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status });
  async function fetch(url, init = {}) {
    const u = new URL(url);
    const method = init.method || 'GET';
    if (u.origin === 'https://api.resend.com') {
      emails.push(JSON.parse(init.body));
      return resendOk ? res({ id: 'em_1' }) : new Response('nope', { status: 403 });
    }
    if (u.pathname === '/rest/v1/feedback') {
      const id = u.searchParams.get('id').replace('eq.', '');
      return res(rows[id] ? [rows[id]] : []);
    }
    if (u.pathname === '/rest/v1/feedback_notifications' && method === 'POST') {
      const { feedback_id } = JSON.parse(init.body);
      if (notified.has(feedback_id)) return res([], 201);
      notified.add(feedback_id);
      return res([{ feedback_id }], 201);
    }
    if (u.pathname === '/rest/v1/feedback_notifications' && method === 'DELETE') {
      notified.delete(u.searchParams.get('feedback_id').replace('eq.', ''));
      return res(null, 204);
    }
    return res({}, 404);
  }
  const environment = { SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: 'service', RESEND_API_KEY: 'resend', ...env };
  const handle = createHandler({ env: k => environment[k], fetch, now: () => NOW });
  const post = body => handle(new Request(`${URL_}/functions/v1/notify-feedback`, { method: 'POST', body: JSON.stringify(body) }));
  return { post, emails, notified };
}

const row = (over = {}) => ({
  id: ID, category: 'bug', message: 'It <b>broke</b> when I saved', app_name: 'flow',
  created_at: new Date(NOW - 30_000).toISOString(), ...over,
});

describe('notify-feedback', () => {
  it('emails a recent, unannounced feedback row, using the database text only', async () => {
    const { post, emails } = setup({ rows: { [ID]: row() } });
    const r = await post({ id: ID, message: 'attacker text', category: 'other' });
    expect(await r.json()).toMatchObject({ ok: true, sent: true });
    expect(emails).toHaveLength(1);
    expect(emails[0].html).toContain('It &lt;b&gt;broke&lt;/b&gt; when I saved');
    expect(emails[0].html).not.toContain('attacker text');
  });

  it('accepts the older webhook shape', async () => {
    const { post, emails } = setup({ rows: { [ID]: row() } });
    await post({ type: 'INSERT', record: { id: ID } });
    expect(emails).toHaveLength(1);
  });

  it('announces a row only once', async () => {
    const { post, emails } = setup({ rows: { [ID]: row() } });
    await post({ id: ID });
    const second = await (await post({ id: ID })).json();
    expect(second.skipped).toBe('already_notified');
    expect(emails).toHaveLength(1);
  });

  it('ignores unknown ids, malformed ids and old rows', async () => {
    const { post, emails } = setup({ rows: { [ID]: row({ created_at: new Date(NOW - RECENT_FEEDBACK_MS - 1000).toISOString() }) } });
    expect((await (await post({ id: ID })).json()).skipped).toBe('not_recent');
    expect((await (await post({ id: '00000000-0000-0000-0000-000000000000' })).json()).skipped).toBe('unknown_feedback');
    expect((await (await post({ id: "x' or 1=1" })).json()).skipped).toBe('no_feedback_id');
    expect((await (await post({ message: 'no id at all' })).json()).skipped).toBe('no_feedback_id');
    expect(emails).toHaveLength(0);
  });

  it('lets a retry try again when the email fails', async () => {
    const { post, notified } = setup({ rows: { [ID]: row() }, resendOk: false });
    const r = await post({ id: ID });
    expect(r.status).toBe(502);
    expect(notified.has(ID)).toBe(false);
  });

  it('does nothing without a Resend key and refuses GET', async () => {
    const { post } = setup({ rows: { [ID]: row() }, env: { RESEND_API_KEY: '' } });
    expect((await (await post({ id: ID })).json()).skipped).toBe('no_api_key');
    const handle = createHandler({ env: () => 'x', fetch: async () => new Response('{}'), now: () => NOW });
    expect((await handle(new Request(URL_, { method: 'GET' }))).status).toBe(405);
  });
});

describe('20270102090000_feedback_notify_without_key.sql', () => {
  const SQL = readFileSync(new URL('../supabase/migrations/20270102090000_feedback_notify_without_key.sql', import.meta.url), 'utf8');
  const CODE = SQL.replace(/--.*$/gm, '');

  it('drops the webhook that carried a key and stores no credential', () => {
    expect(CODE).toMatch(/drop trigger if exists "notify-feedback" on public\.feedback/i);
    expect(CODE).not.toMatch(/eyJ/);
    expect(CODE).not.toMatch(/service_role_key|current_setting|authorization/i);
  });

  it('reads the URL from Vault and posts only the id', () => {
    expect(CODE).toMatch(/vault\.decrypted_secrets where name = 'project_url'/i);
    expect(CODE).toMatch(/jsonb_build_object\('id', NEW\.id\)/);
  });

  it('is locked down: fixed search_path, no API execute, RLS with no client access', () => {
    expect(CODE).toMatch(/security definer\s+set search_path = public, extensions/i);
    expect(CODE).toMatch(/revoke all on function public\.notify_feedback_insert\(\) from public, anon, authenticated/i);
    expect(CODE).toMatch(/alter table public\.feedback_notifications enable row level security/i);
    expect(CODE).toMatch(/using \(false\) with check \(false\)/i);
  });
});
