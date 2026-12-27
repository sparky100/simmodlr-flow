-- Whose key paid for each AI request, plus a report an admin can slice by
-- app, feature, model and person.
--
--   key_source  'platform' = ran on the platform's key (what the operator pays)
--               'own'      = ran on the user's own saved key (their cost)
--               'unknown'  = not recorded: requests since saved keys went live
--                            (llm-proxy version 27, 2026-12-27 12:15:30 UTC) and
--                            before the proxy started recording this, which could
--                            have run on either key.
-- Rows before version 27 predate saved keys, so they all ran on the platform key.

ALTER TABLE public.llm_usage
  ADD COLUMN IF NOT EXISTS key_source text NOT NULL DEFAULT 'unknown'
  CHECK (key_source IN ('platform', 'own', 'unknown'));

UPDATE public.llm_usage SET key_source = 'platform'
 WHERE key_source = 'unknown' AND created_at < timestamptz '2026-12-27 12:15:30+00';

-- One row per app, feature, model, key source and person over the last N days
-- (admins only, through the table's row-level security). The screen groups
-- these however it needs, so one call serves every view.
CREATE OR REPLACE FUNCTION public.get_llm_usage_report(p_days integer DEFAULT 30)
RETURNS TABLE (
  app text, feature text, model text, key_source text, user_id uuid, calls bigint,
  input_tokens bigint, output_tokens bigint, cache_read_tokens bigint, cache_write_tokens bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT u.app, u.feature, u.model, u.key_source, u.user_id, count(*),
         sum(u.input_tokens)::bigint, sum(u.output_tokens)::bigint,
         sum(u.cache_read_tokens)::bigint, sum(u.cache_write_tokens)::bigint
    FROM public.llm_usage u
   WHERE u.created_at >= now() - make_interval(days => LEAST(GREATEST(p_days, 1), 365))
   GROUP BY u.app, u.feature, u.model, u.key_source, u.user_id
   ORDER BY sum(u.input_tokens) + sum(u.output_tokens) DESC
   LIMIT 5000;
$$;

REVOKE EXECUTE ON FUNCTION public.get_llm_usage_report(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_llm_usage_report(integer) TO authenticated;
