-- One AI access policy for Flow, Loop and Lens (they share this database and
-- the llm-proxy). Help is always free and never counted; everything else can
-- be free for everyone, a free taster then the user's own key, or own key only.
--
-- The global setting is a platform_config row, key 'ai_policy' (admins already
-- read and write that table; absent row = free for everyone, as today):
--   { "mode": "free" | "taster" | "key_required",
--     "tasterRequests": 15, "tasterDays": 30,
--     "enforceFrom": null | ISO timestamp }   -- notice period: before this date
--                                                everyone is treated as free
--
-- A person can differ from the default:
--   mode   null = follow the default, or 'free', 'key_required', 'blocked'
--          ('blocked' = no AI at all except Help, even with their own key)
--   extra_requests / extra_days  lengthen the taster for this person only
-- Written by admins; the proxy reads it with the service role.

CREATE TABLE IF NOT EXISTS public.user_ai_overrides (
  user_id        uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mode           text CHECK (mode IS NULL OR mode IN ('free', 'key_required', 'blocked')),
  extra_requests integer NOT NULL DEFAULT 0 CHECK (extra_requests BETWEEN 0 AND 10000),
  extra_days     integer NOT NULL DEFAULT 0 CHECK (extra_days BETWEEN 0 AND 3650),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.user_ai_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_ai_overrides_admin_all ON public.user_ai_overrides;
CREATE POLICY user_ai_overrides_admin_all ON public.user_ai_overrides
  FOR ALL TO authenticated
  USING (public.is_admin((SELECT auth.uid())))
  WITH CHECK (public.is_admin((SELECT auth.uid())));

REVOKE ALL ON public.user_ai_overrides FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_ai_overrides TO authenticated;

-- The taster counts a person's requests that did not run on their own key and
-- were not Help, oldest first.
CREATE INDEX IF NOT EXISTS llm_usage_user_idx ON public.llm_usage (user_id, created_at);
