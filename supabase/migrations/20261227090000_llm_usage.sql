-- Token usage of the shared llm-proxy, one row per provider call.
--
-- Lens, Flow and Loop all call the same llm-proxy; this is how to tell what
-- each app and feature spends. Counts only: no prompt, reply or user text is
-- stored. Written by the edge function with the service role; admins can read
-- it. Nobody else has any access.
--
--   app      'lens' | 'flow' | 'loop' | 'unknown' (client that doesn't say)
--   feature  a short label the client sends (e.g. 'help', 'extract_notes');
--            falls back to the request kind when a client sends none

CREATE TABLE IF NOT EXISTS public.llm_usage (
  id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at         timestamptz NOT NULL DEFAULT now(),
  user_id            uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  app                text        NOT NULL CHECK (char_length(app) <= 20),
  feature            text        NOT NULL CHECK (char_length(feature) <= 48),
  kind               text        NOT NULL CHECK (char_length(kind) <= 48),
  model              text        NOT NULL CHECK (char_length(model) <= 100),
  input_tokens       integer     NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens      integer     NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cache_read_tokens  integer     NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens integer     NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  max_tokens         integer,
  streamed           boolean     NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS llm_usage_created_idx ON public.llm_usage (created_at DESC);
CREATE INDEX IF NOT EXISTS llm_usage_app_feature_idx ON public.llm_usage (app, feature, created_at DESC);

ALTER TABLE public.llm_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS llm_usage_admin_read ON public.llm_usage;
CREATE POLICY llm_usage_admin_read ON public.llm_usage
  FOR SELECT TO authenticated
  USING (public.is_admin((SELECT auth.uid())));

REVOKE ALL ON public.llm_usage FROM anon, authenticated;
GRANT SELECT ON public.llm_usage TO authenticated;

-- Totals per app, feature and model over the last N days (admins only).
CREATE OR REPLACE FUNCTION public.get_llm_usage_summary(p_days integer DEFAULT 30)
RETURNS TABLE (
  app text, feature text, model text, calls bigint,
  input_tokens bigint, output_tokens bigint, cache_read_tokens bigint, cache_write_tokens bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT u.app, u.feature, u.model, count(*),
         sum(u.input_tokens)::bigint, sum(u.output_tokens)::bigint,
         sum(u.cache_read_tokens)::bigint, sum(u.cache_write_tokens)::bigint
    FROM public.llm_usage u
   WHERE u.created_at >= now() - make_interval(days => GREATEST(p_days, 1))
   GROUP BY u.app, u.feature, u.model
   ORDER BY sum(u.input_tokens) + sum(u.output_tokens) DESC;
$$;
